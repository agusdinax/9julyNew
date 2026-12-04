import { Router } from 'express';
import mongoose from 'mongoose';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { Product, Settings, Order, Inquiry } from '../models.js';
import {
  text,
  itemsSchema,
  id,
  priceItems,
  totalOf,
  HttpError,
  audit,
  rateLimitError,
} from '../lib.js';
import { adminOnly } from './auth.js';
import { pendingTodayFilter } from '../permissions.js';
import { serveImage } from './product-images.js';
const contact = {
  customerName: text(100).min(2),
  phone: z
    .string()
    .trim()
    .regex(/^[+\d ()-]{8,30}$/, 'Teléfono inválido'),
};
export function publicRoutes() {
  const router = Router();
  router.get('/products/:id/images/:imageId', serveImage(true));
  router.get('/catalog', async (req, res) =>
    res.json({
      products: await Product.find({
        active: true,
        webVisible: { $ne: false },
        deleted: { $ne: true },
      })
        .select('-deleted')
        .sort({ category: 1, name: 1 })
        .limit(1000),
      settings: await Settings.findById('store'),
    }),
  );
  router.use(
    rateLimit({
      windowMs: 60 * 60 * 1000,
      limit: 30,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
      handler: rateLimitError('Alcanzaste el límite de solicitudes. Probá más tarde.'),
    }),
  );
  router.post('/orders', async (req, res) => {
    const input = z
      .object({ ...contact, note: text(500), items: itemsSchema })
      .strict()
      .parse(req.body);
    const items = await priceItems(input.items, null, { publicAccess: true });
    const order = await Order.create({ ...input, items, totalCents: totalOf(items) });
    res.status(201).json({ _id: order._id, totalCents: order.totalCents, status: order.status });
  });
  router.post('/inquiries', async (req, res) => {
    const input = z
      .object({ ...contact, message: text(2000).min(10) })
      .strict()
      .parse(req.body);
    const inquiry = await Inquiry.create(input);
    res.status(201).json({ _id: inquiry._id });
  });
  return router;
}
const transitions = {
  PENDING: ['CONFIRMED', 'CANCELLED'],
  CONFIRMED: ['READY', 'CANCELLED'],
  READY: ['COMPLETED', 'CANCELLED'],
  COMPLETED: [],
  CANCELLED: [],
};
export function orderRoutes(config) {
  const router = Router();
  router.get('/orders', async (req, res) =>
    res.json(
      await Order.find(
        req.user.role !== 'ADMIN' || req.query.pendingToday === '1'
          ? pendingTodayFilter(config.timezone)
          : {},
      )
        .sort({ createdAt: -1 })
        .limit(200),
    ),
  );
  router.patch('/orders/:id/status', async (req, res) => {
    id.parse(req.params.id);
    const { status } = z
      .object({ status: z.enum(['CONFIRMED', 'READY', 'COMPLETED', 'CANCELLED']) })
      .strict()
      .parse(req.body);
    const order = await mongoose.connection.transaction(async (session) => {
      const o = await Order.findOne({
        _id: req.params.id,
        ...(req.user.role === 'ADMIN' ? {} : pendingTodayFilter(config.timezone)),
      }).session(session);
      if (!o) throw new HttpError(404, 'Pedido inexistente');
      if (!transitions[o.status].includes(status))
        throw new HttpError(409, 'Cambio de estado inválido');
      if (status === 'COMPLETED' && !o.paid)
        throw new HttpError(409, 'Primero registrá el cobro en caja');
      if (status === 'CANCELLED' && o.paid)
        throw new HttpError(409, 'Un pedido cobrado requiere un proceso de devolución');
      o.status = status;
      await o.save({ session });
      await audit(req.user._id, 'ORDER_STATUS_CHANGED', o._id, { status }, session);
      return o;
    });
    res.json(order);
  });
  router.get('/inquiries', adminOnly, async (req, res) =>
    res.json(await Inquiry.find().sort({ createdAt: -1 }).limit(200)),
  );
  router.patch('/inquiries/:id', adminOnly, async (req, res) => {
    id.parse(req.params.id);
    const input = z
      .object({ status: z.enum(['NEW', 'RESOLVED']) })
      .strict()
      .parse(req.body);
    const inquiry = await mongoose.connection.transaction(async (session) => {
      const i = await Inquiry.findByIdAndUpdate(req.params.id, input, { new: true, session });
      if (!i) throw new HttpError(404, 'Consulta inexistente');
      await audit(req.user._id, 'INQUIRY_UPDATED', i._id, input, session);
      return i;
    });
    res.json(inquiry);
  });
  return router;
}
