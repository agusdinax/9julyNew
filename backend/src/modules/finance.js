import { Router } from 'express';
import { z } from 'zod';
import mongoose from 'mongoose';
import { createHash } from 'node:crypto';
import { Sale, Expense } from '../models.js';
import { adminOnly } from './auth.js';
import { cents, text, audit, HttpError } from '../lib.js';
export const expenseCategories = [
  'DAILY',
  'SUPPLIER',
  'SERVICES',
  'SALARY',
  'RENT',
  'TAX',
  'MAINTENANCE',
  'OTHER',
];
export const dateInput = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((s) => {
    const d = new Date(s + 'T12:00:00Z');
    return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === s;
  }, 'Fecha inválida');
export function financeRoutes(config) {
  const router = Router();
  router.use(adminOnly);
  const day = {
    $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: config.timezone },
  };
  router.post('/expenses', async (req, res) => {
    const input = z
      .object({
        idempotencyKey: z.string().uuid(),
        businessDate: dateInput,
        amountCents: cents.positive(),
        description: text(500).min(3),
        category: z.enum(expenseCategories),
        paymentMethod: z.enum(['CASH', 'CARD', 'TRANSFER']),
      })
      .strict()
      .parse(req.body);
    const hash = createHash('sha256').update(JSON.stringify(input)).digest('hex');
    const result = await mongoose.connection.transaction(async (session) => {
      const existing = await Expense.findOne({ idempotencyKey: input.idempotencyKey }).session(
        session,
      );
      if (existing) {
        if (existing.requestHash !== hash || String(existing.createdBy) !== String(req.user._id))
          throw new HttpError(409, 'La clave de gasto ya fue utilizada');
        return existing;
      }
      const [expense] = await Expense.create(
        [{ ...input, createdBy: req.user._id, requestHash: hash }],
        { session },
      );
      await audit(
        req.user._id,
        'EXPENSE_CREATED',
        expense._id,
        { ...input, source: 'BUSINESS' },
        session,
      );
      return expense;
    });
    res.status(201).json(result);
  });
  router.get('/reports', async (req, res) => {
    const q = z
      .object({
        from: dateInput,
        to: dateInput,
        page: z.coerce.number().int().min(1).max(100000).default(1),
        expensePage: z.coerce.number().int().min(1).max(100000).default(1),
      })
      .strict()
      .parse(req.query);
    const span = (new Date(q.to) - new Date(q.from)) / 86400000;
    if (span < 0 || span > 365)
      throw new HttpError(400, 'Elegí un período de hasta 366 días con fechas ordenadas');
    const match = { reportDate: { $gte: q.from, $lte: q.to } };
    const group = (key, field) => [
      { $group: { _id: key, amountCents: { $sum: field }, count: { $sum: 1 } } },
      { $sort: { _id: 1 } },
    ];
    const result = await mongoose.connection.transaction(
      async (session) => {
        const [sales] = await Sale.aggregate([
          { $set: { reportDate: day } },
          { $match: match },
          {
            $facet: {
              totals: group(null, '$totalCents'),
              days: group('$reportDate', '$totalCents'),
              methods: group('$paymentMethod', '$totalCents'),
              products: [
                { $unwind: '$items' },
                {
                  $group: {
                    _id: { productId: '$items.productId', unit: '$items.unit' },
                    name: { $last: '$items.name' },
                    quantity: { $sum: '$items.quantity' },
                    amountCents: { $sum: '$items.totalCents' },
                  },
                },
                { $sort: { amountCents: -1, '_id.productId': 1 } },
              ],
              rows: [
                { $sort: { createdAt: -1, _id: -1 } },
                { $skip: (q.page - 1) * 25 },
                { $limit: 25 },
                { $project: { requestHash: 0, idempotencyKey: 0 } },
              ],
            },
          },
        ]).session(session);
        const [expenses] = await Expense.aggregate([
          { $set: { reportDate: { $ifNull: ['$businessDate', day] } } },
          { $match: match },
          {
            $facet: {
              totals: group(null, '$amountCents'),
              days: group('$reportDate', '$amountCents'),
              categories: group('$category', '$amountCents'),
              methods: group('$paymentMethod', '$amountCents'),
              rows: [
                { $sort: { reportDate: -1, createdAt: -1, _id: -1 } },
                { $skip: (q.expensePage - 1) * 25 },
                { $limit: 25 },
                { $project: { requestHash: 0, idempotencyKey: 0 } },
              ],
            },
          },
        ]).session(session);
        return { sales, expenses };
      },
      { readConcern: { level: 'snapshot' } },
    );
    res.json({
      ...result,
      from: q.from,
      to: q.to,
      page: q.page,
      expensePage: q.expensePage,
      pageSize: 25,
    });
  });
  return router;
}
