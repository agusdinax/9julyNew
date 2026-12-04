import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { ProductionOrder, Product, WeeklyMenu } from '../models.js';
import { weekOf } from './menus.js';
import { sectors, userZones } from '../permissions.js';
import { text, id, HttpError, audit } from '../lib.js';

const dateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => {
    const date = new Date(`${value}T00:00:00Z`);
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
  }, 'Fecha inválida');
const inputSchema = z
  .object({
    sector: z.enum(sectors),
    customerName: text(100),
    product: text(650).min(2),
    description: text(2000),
    quantity: z.number().finite().positive().max(10000),
    unit: z.enum(['unidad', 'docena', 'kg']).optional(),
    scheduledDate: dateSchema.nullable().optional(),
  })
  .strict();
const transitions = {
  PENDING: ['CONFIRMED', 'READY', 'CANCELLED'],
  CONFIRMED: ['READY', 'CANCELLED'],
  READY: ['COMPLETED', 'CANCELLED'],
  COMPLETED: [],
  CANCELLED: [],
};
export function productionRoutes(config) {
  const router = Router();
  const scope = (req) => ({ sector: { $in: userZones(req.user) } });
  const authorize = (req, sector) => {
    if (!userZones(req.user).includes(sector))
      throw new HttpError(403, 'Solo podés administrar pedidos de tu sector');
  };
  const event = (req, status) => ({ status, actorName: req.user.name, at: new Date() });
  const today = () =>
    new Intl.DateTimeFormat('en-CA', {
      timeZone: config.timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  router.get('/production-orders/options', async (req, res) => {
    const { date = today() } = z.object({ date: dateSchema.optional() }).strict().parse(req.query);
    const [products, menu] = await Promise.all([
      Product.find({ active: true, deleted: { $ne: true } })
        .select('name category unit')
        .sort({ name: 1 })
        .lean(),
      WeeklyMenu.findOne({ weekStart: weekOf(date) }).lean(),
    ]);
    const day = menu?.days.find((day) => day.date === date);
    res.json({
      date,
      menu: menu
        ? {
            weekStart: menu.weekStart,
            days: menu.days.map(({ date, closed, closedLabel, sandwiches, caloric, light }) => ({
              date,
              closed,
              closedLabel,
              sandwiches,
              caloric,
              light,
            })),
            vegetarian: menu.vegetarian,
            salads: menu.salads,
            notes: menu.notes,
          }
        : null,
      options: [
        ...products.map((product) => ({
          id: String(product._id),
          name: product.name,
          category: product.category,
          unit: product.unit,
          source: 'product',
        })),
        ...(!day || day.closed
          ? []
          : [
              ['caloric', 'Menú calórico', day.caloric],
              ['light', 'Menú light', day.light],
              ['sandwiches', 'Sándwiches', day.sandwiches],
              ['vegetarian', 'Opciones vegetarianas', menu.vegetarian],
              ['salads', 'Ensaladas', menu.salads],
            ]
              .filter(([, , detail]) => detail?.trim())
              .map(([kind, label, detail]) => ({
                id: `${date}-${kind}`,
                name: `${label}: ${detail}`,
                unit: 'unidad',
                source: 'menu',
              }))),
      ],
    });
  });
  router.get('/production-orders/summary', async (req, res) => {
    const date = today();
    const active = { $in: ['$status', ['PENDING', 'CONFIRMED', 'READY']] };
    const rows = await ProductionOrder.aggregate([
      { $match: scope(req) },
      {
        $group: {
          _id: '$sector',
          pending: { $sum: { $cond: [active, 1, 0] } },
          current: {
            $sum: { $cond: [{ $and: [active, { $eq: ['$scheduledDate', date] }] }, 1, 0] },
          },
          completed: { $sum: { $cond: [{ $eq: ['$status', 'COMPLETED'] }, 1, 0] } },
        },
      },
    ]);
    res.json({
      date,
      sectors: sectors
        .filter((sector) => userZones(req.user).includes(sector))
        .map((sector) => {
          const row = rows.find((row) => row._id === sector);
          return {
            sector,
            pending: row?.pending || 0,
            current: row?.current || 0,
            completed: row?.completed || 0,
          };
        }),
    });
  });
  router.get('/production-orders', async (req, res) => {
    const query = z
      .object({
        sector: z.enum(sectors).optional(),
        view: z.enum(['active', 'history']).default('active'),
        page: z.coerce.number().int().min(1).max(100000).default(1),
        scheduledDate: dateSchema.optional(),
      })
      .strict()
      .parse(req.query);
    if (query.sector) authorize(req, query.sector);
    const filter = {
      ...scope(req),
      ...(query.sector ? { sector: query.sector } : {}),
      ...(query.scheduledDate ? { scheduledDate: query.scheduledDate } : {}),
      status:
        query.view === 'history'
          ? { $in: ['COMPLETED', 'CANCELLED'] }
          : { $in: ['PENDING', 'CONFIRMED', 'READY'] },
    };
    res.json(
      await ProductionOrder.find(filter)
        .sort({ createdAt: -1, _id: -1 })
        .skip((query.page - 1) * 50)
        .limit(50),
    );
  });
  router.post('/production-orders', async (req, res) => {
    const input = inputSchema.parse(req.body);
    authorize(req, input.sector);
    const order = await mongoose.connection.transaction(async (session) => {
      const [o] = await ProductionOrder.create(
        [
          {
            ...input,
            scheduledDate: input.scheduledDate === undefined ? today() : input.scheduledDate,
            createdBy: req.user._id,
            sourceRole: req.user.role,
            history: [event(req, 'PENDING')],
          },
        ],
        { session },
      );
      await audit(req.user._id, 'PRODUCTION_CREATED', o._id, { sector: o.sector }, session);
      return o;
    });
    res.status(201).json(order);
  });
  router.patch('/production-orders/:id', async (req, res) => {
    id.parse(req.params.id);
    const input = inputSchema.parse(req.body);
    authorize(req, input.sector);
    const order = await mongoose.connection.transaction(async (session) => {
      const o = await ProductionOrder.findOne({ _id: req.params.id, ...scope(req) }).session(
        session,
      );
      if (!o) throw new HttpError(404, 'Pedido inexistente');
      if (['COMPLETED', 'CANCELLED'].includes(o.status))
        throw new HttpError(409, 'El pedido ya está cerrado');
      if (input.sector !== o.sector)
        throw new HttpError(409, 'No se puede cambiar el sector del pedido');
      Object.assign(o, input);
      o.history.push(event(req, 'EDITED'));
      await o.save({ session });
      await audit(req.user._id, 'PRODUCTION_EDITED', o._id, input, session);
      return o;
    });
    res.json(order);
  });
  router.patch('/production-orders/:id/status', async (req, res) => {
    id.parse(req.params.id);
    const { status } = z
      .object({ status: z.enum(['CONFIRMED', 'READY', 'COMPLETED', 'CANCELLED']) })
      .strict()
      .parse(req.body);
    const order = await mongoose.connection.transaction(async (session) => {
      const o = await ProductionOrder.findOne({ _id: req.params.id, ...scope(req) }).session(
        session,
      );
      if (!o) throw new HttpError(404, 'Pedido inexistente');
      if (!transitions[o.status].includes(status))
        throw new HttpError(409, 'Cambio de estado inválido');
      o.status = status;
      o.history.push(event(req, status));
      await o.save({ session });
      await audit(req.user._id, 'PRODUCTION_STATUS_CHANGED', o._id, { status }, session);
      return o;
    });
    res.json(order);
  });
  return router;
}
