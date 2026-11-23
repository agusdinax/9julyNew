import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { SupplierOrder } from '../models.js';
import { roles, userZones, hasAccess } from '../permissions.js';
import { text, id, HttpError, audit } from '../lib.js';

const manager = (req) =>
  ['ADMIN', 'MOSTRADOR'].includes(req.user.role) ||
  (!roles.includes(req.user.role) && hasAccess(req.user, 'suppliers'));
const scope = (req) => ({ sector: { $in: userZones(req.user) } });
const inputSchema = z
  .object({
    sector: z.enum(roles),
    supplier: text(150),
    product: text(150).min(2),
    quantity: z.number().finite().positive().max(100000),
    unit: text(40).min(1),
    description: text(2000),
    priority: z.number().int().min(0).max(2),
  })
  .strict();
const transitions = {
  PENDING: ['ORDERED', 'CANCELLED'],
  ORDERED: ['COMPLETED', 'CANCELLED'],
  COMPLETED: [],
  CANCELLED: [],
};
export function supplierRoutes() {
  const router = Router();
  const event = (req, status) => ({ status, actorName: req.user.name, at: new Date() });
  const authorize = (req, sector) => {
    if (!userZones(req.user).includes(sector))
      throw new HttpError(403, 'Solo podés cargar necesidades de tu sector');
  };
  router.get('/supplier-orders/summary', async (req, res) => {
    const rows = await SupplierOrder.aggregate([
      { $match: scope(req) },
      {
        $group: {
          _id: '$sector',
          pending: { $sum: { $cond: [{ $eq: ['$status', 'PENDING'] }, 1, 0] } },
          active: { $sum: { $cond: [{ $eq: ['$status', 'ORDERED'] }, 1, 0] } },
          urgent: {
            $sum: {
              $cond: [
                { $and: [{ $in: ['$status', ['PENDING', 'ORDERED']] }, { $eq: ['$priority', 2] }] },
                1,
                0,
              ],
            },
          },
          completed: { $sum: { $cond: [{ $eq: ['$status', 'COMPLETED'] }, 1, 0] } },
        },
      },
    ]);
    const sectors = userZones(req.user).map((sector) => {
      const row = rows.find((r) => r._id === sector);
      return {
        sector,
        pending: row?.pending || 0,
        active: row?.active || 0,
        urgent: row?.urgent || 0,
        completed: row?.completed || 0,
      };
    });
    const totals = sectors.reduce(
      (sum, row) => ({
        pending: sum.pending + row.pending,
        active: sum.active + row.active,
        urgent: sum.urgent + row.urgent,
        completed: sum.completed + row.completed,
      }),
      { pending: 0, active: 0, urgent: 0, completed: 0 },
    );
    res.json({ sectors, totals });
  });
  router.get('/supplier-orders', async (req, res) => {
    const query = z
      .object({
        sector: z.enum(roles).optional(),
        status: z.enum(['OPEN', 'PENDING', 'ORDERED', 'COMPLETED', 'CANCELLED']).default('OPEN'),
        priority: z.coerce.number().int().min(0).max(2).optional(),
        page: z.coerce.number().int().min(1).max(100000).default(1),
      })
      .strict()
      .parse(req.query);
    if (query.sector) authorize(req, query.sector);
    const filter = {
      ...scope(req),
      ...(query.sector ? { sector: query.sector } : {}),
      status: query.status === 'OPEN' ? { $in: ['PENDING', 'ORDERED'] } : query.status,
      ...(query.priority !== undefined ? { priority: query.priority } : {}),
    };
    const [items, total] = await Promise.all([
      SupplierOrder.find(filter)
        .sort({ priority: -1, createdAt: -1, _id: -1 })
        .skip((query.page - 1) * 50)
        .limit(50),
      SupplierOrder.countDocuments(filter),
    ]);
    res.json({ items, total });
  });
  router.post('/supplier-orders', async (req, res) => {
    const input = inputSchema.parse(req.body);
    authorize(req, input.sector);
    const order = await mongoose.connection.transaction(async (session) => {
      const [o] = await SupplierOrder.create(
        [
          {
            ...input,
            createdBy: req.user._id,
            createdByName: req.user.name,
            history: [event(req, 'PENDING')],
          },
        ],
        { session },
      );
      await audit(req.user._id, 'SUPPLIER_ORDER_CREATED', o._id, input, session);
      return o;
    });
    res.status(201).json(order);
  });
  router.patch('/supplier-orders/:id', async (req, res) => {
    id.parse(req.params.id);
    const input = inputSchema.parse(req.body);
    authorize(req, input.sector);
    const order = await mongoose.connection.transaction(async (session) => {
      const o = await SupplierOrder.findOne({ _id: req.params.id, ...scope(req) }).session(session);
      if (!o) throw new HttpError(404, 'Pedido inexistente');
      if (o.status !== 'PENDING')
        throw new HttpError(409, 'Solo se editan solicitudes pendientes de pedir');
      if (o.sector !== input.sector) throw new HttpError(409, 'No se puede cambiar el sector');
      Object.assign(o, input);
      o.history.push(event(req, 'EDITED'));
      await o.save({ session });
      await audit(req.user._id, 'SUPPLIER_ORDER_EDITED', o._id, input, session);
      return o;
    });
    res.json(order);
  });
  router.patch('/supplier-orders/:id/status', async (req, res) => {
    if (!manager(req))
      throw new HttpError(403, 'Mostrador o Administración deben gestionar la compra');
    id.parse(req.params.id);
    const { status } = z
      .object({ status: z.enum(['ORDERED', 'COMPLETED', 'CANCELLED']) })
      .strict()
      .parse(req.body);
    const order = await mongoose.connection.transaction(async (session) => {
      const o = await SupplierOrder.findOne({ _id: req.params.id, ...scope(req) }).session(session);
      if (!o) throw new HttpError(404, 'Pedido inexistente');
      if (!transitions[o.status].includes(status))
        throw new HttpError(409, 'Cambio de estado inválido');
      o.status = status;
      o.history.push(event(req, status));
      await o.save({ session });
      await audit(req.user._id, 'SUPPLIER_ORDER_STATUS_CHANGED', o._id, { status }, session);
      return o;
    });
    res.json(order);
  });
  return router;
}
