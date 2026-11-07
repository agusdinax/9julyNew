import { Router } from 'express';
import { createHash } from 'node:crypto';
import mongoose from 'mongoose';
import { z } from 'zod';
import { CashSession, Sale, Order, Expense, Product } from '../models.js';
import {
  cents,
  text,
  id,
  itemsSchema,
  priceItems,
  totalOf,
  summarize,
  HttpError,
  audit,
} from '../lib.js';
import { adminOnly } from './auth.js';
import { expenseCategories } from './finance.js';
import { cashView, pendingTodayFilter } from '../permissions.js';
const saleInput = z
  .object({
    idempotencyKey: z.string().uuid(),
    items: itemsSchema,
    paymentMethod: z.enum(['CASH', 'CARD', 'TRANSFER']),
    orderId: id.optional(),
    description: text(500).optional(),
  })
  .strict();

export function cashRoutes(config) {
  const router = Router();
  router.get('/current', async (req, res) => {
    const cash = await CashSession.findOne({ status: 'OPEN' }).lean();
    if (req.user.role !== 'ADMIN') {
      const sales = cash
        ? await Sale.find({ cashSessionId: cash._id })
            .select('-requestHash -idempotencyKey')
            .sort({ createdAt: -1 })
            .limit(1000)
            .lean()
        : [];
      return res.json({ session: cashView(req.user, cash), sales });
    }
    if (!cash)
      return res.json({ session: null, sales: [], expenses: [], summary: summarize(0, []) });
    const expenses = await Expense.find({ cashSessionId: cash._id })
      .sort({ createdAt: -1 })
      .populate('createdBy', 'name')
      .lean();
    const sales = await Sale.find({ cashSessionId: cash._id }).sort({ createdAt: -1 }).lean();
    res.json({
      session: cash,
      sales: sales.slice(0, 1000),
      expenses,
      summary: summarize(cash.openingCents, sales, expenses),
    });
  });
  router.get('/history', adminOnly, async (req, res) =>
    res.json(await CashSession.find({ status: 'CLOSED' }).sort({ closedAt: -1 }).limit(60)),
  );
  router.post('/open', async (req, res) => {
    const input = z.object({ openingCents: cents }).strict().parse(req.body);
    const cash = await mongoose.connection.transaction(async (session) => {
      if (await CashSession.exists({ status: 'OPEN' }).session(session))
        throw new HttpError(409, 'Ya hay una caja abierta');
      const [c] = await CashSession.create(
        [
          {
            ...input,
            status: 'OPEN',
            openedBy: req.user._id,
            openedAt: new Date(),
            businessDate: new Intl.DateTimeFormat('en-CA', {
              timeZone: config.timezone,
              year: 'numeric',
              month: '2-digit',
              day: '2-digit',
            }).format(new Date()),
          },
        ],
        { session },
      );
      await audit(req.user._id, 'CASH_OPENED', c._id, input, session);
      return c;
    });
    res.status(201).json(cashView(req.user, cash));
  });
  router.post('/sales', async (req, res) => {
    const input = saleInput.parse(req.body);
    const hash = createHash('sha256').update(JSON.stringify(input)).digest('hex');
    const sale = await mongoose.connection.transaction(async (session) => {
      const existing = await Sale.findOne({ idempotencyKey: input.idempotencyKey }).session(
        session,
      );
      if (existing) {
        if (existing.requestHash !== hash || String(existing.createdBy) !== String(req.user._id))
          throw new HttpError(409, 'La clave de cobro ya fue utilizada');
        return existing;
      }
      // Every sale and close writes this document: Mongo retries conflicting transactions.
      const cash = await CashSession.findOneAndUpdate(
        { status: 'OPEN' },
        { $inc: { revision: 1 } },
        { new: true, session },
      );
      if (!cash) throw new HttpError(409, 'Abrí una caja antes de registrar ventas');
      let items;
      if (input.orderId) {
        const order = await Order.findOneAndUpdate(
          {
            _id: input.orderId,
            paid: false,
            ...(req.user.role === 'ADMIN'
              ? { status: { $ne: 'CANCELLED' } }
              : pendingTodayFilter(config.timezone)),
          },
          { $set: { paid: true } },
          { new: true, session },
        );
        if (!order) throw new HttpError(409, 'El pedido no está disponible para cobrar');
        // Use the accepted web quote, not current catalog prices or client totals.
        const requested = input.items
          .map((i) => `${i.productId}:${i.quantity}`)
          .sort()
          .join('|');
        const stored = order.items
          .map((i) => `${i.productId}:${i.quantity}`)
          .sort()
          .join('|');
        if (requested !== stored)
          throw new HttpError(409, 'Los productos no coinciden con el pedido');
        items = order.items.map((i) => i.toObject());
      } else {
        items = await priceItems(input.items, session);
      }
      const [created] = await Sale.create(
        [
          {
            cashSessionId: cash._id,
            createdBy: req.user._id,
            orderId: input.orderId,
            idempotencyKey: input.idempotencyKey,
            requestHash: hash,
            items,
            totalCents: totalOf(items),
            paymentMethod: input.paymentMethod,
            description: input.description || '',
          },
        ],
        { session },
      );
      await audit(
        req.user._id,
        'SALE_CREATED',
        created._id,
        { totalCents: created.totalCents },
        session,
      );
      return created;
    });
    res.status(201).json(sale);
  });
  router.patch('/sales/:id', async (req, res) => {
    id.parse(req.params.id);
    const input = z
      .object({
        revision: z.number().int().nonnegative(),
        description: text(500),
        paymentMethod: z.enum(['CASH', 'CARD', 'TRANSFER']),
        items: z
          .array(
            z
              .object({
                productId: id,
                quantity: z
                  .number()
                  .positive()
                  .max(1000)
                  .refine(
                    (n) => Math.abs(n * 1000 - Math.round(n * 1000)) < 0.000001,
                    'Máximo 3 decimales',
                  ),
                priceCents: cents,
              })
              .strict(),
          )
          .min(1)
          .max(100)
          .refine(
            (items) => new Set(items.map((i) => i.productId)).size === items.length,
            'No repetir productos',
          ),
      })
      .strict()
      .parse(req.body);
    const result = await mongoose.connection.transaction(async (session) => {
      const sale = await Sale.findById(req.params.id).session(session);
      if (!sale) throw new HttpError(404, 'Venta inexistente');
      const cash = await CashSession.findOneAndUpdate(
        { _id: sale.cashSessionId, status: 'OPEN' },
        { $inc: { revision: 1 } },
        { new: true, session },
      );
      if (!cash) throw new HttpError(409, 'Solo se pueden editar ventas de una caja abierta');
      if ((sale.revision || 0) !== input.revision)
        throw new HttpError(
          409,
          'La venta fue modificada por otra persona. Actualizá el listado y volvé a abrirla.',
        );
      const before = {
        items: sale.items.toObject(),
        totalCents: sale.totalCents,
        paymentMethod: sale.paymentMethod,
        description: sale.description || '',
        revision: sale.revision || 0,
      };
      const products = await Product.find({
        _id: { $in: input.items.map((i) => i.productId) },
        active: true,
      }).session(session);
      const items = input.items.map((item) => {
        const source =
          sale.items.find((i) => String(i.productId) === item.productId) ||
          products.find((p) => String(p._id) === item.productId);
        if (!source) throw new HttpError(409, 'Un producto agregado ya no está disponible');
        if (source.unit !== 'kg' && !Number.isInteger(item.quantity))
          throw new HttpError(400, 'Unidad y docena requieren cantidades enteras');
        return {
          ...item,
          name: source.name,
          unit: source.unit,
          totalCents: Math.round(item.priceCents * item.quantity),
        };
      });
      Object.assign(sale, {
        items,
        totalCents: totalOf(items),
        paymentMethod: input.paymentMethod,
        description: input.description,
        revision: input.revision + 1,
        updatedBy: req.user._id,
      });
      await sale.save({ session });
      if (sale.orderId)
        await Order.updateOne(
          { _id: sale.orderId },
          { $set: { items, totalCents: sale.totalCents } },
          { session },
        );
      await audit(
        req.user._id,
        'SALE_UPDATED',
        sale._id,
        {
          before,
          after: {
            items,
            totalCents: sale.totalCents,
            paymentMethod: sale.paymentMethod,
            description: sale.description,
            revision: sale.revision,
          },
        },
        session,
      );
      return sale;
    });
    res.json(result);
  });
  router.get('/expenses', adminOnly, async (req, res) => {
    const filter = req.query.sessionId ? { cashSessionId: id.parse(req.query.sessionId) } : {};
    res.json(
      await Expense.find(filter).sort({ createdAt: -1 }).limit(500).populate('createdBy', 'name'),
    );
  });
  router.post('/expenses', async (req, res) => {
    const input = z
      .object({
        idempotencyKey: z.string().uuid(),
        amountCents: cents.refine((n) => n > 0, 'El monto debe ser mayor a cero'),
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
      const cash = await CashSession.findOneAndUpdate(
        { status: 'OPEN' },
        { $inc: { revision: 1 } },
        { new: true, session },
      );
      if (!cash) throw new HttpError(409, 'Abrí una caja antes de registrar un gasto');
      const [expense] = await Expense.create(
        [{ ...input, cashSessionId: cash._id, createdBy: req.user._id, requestHash: hash }],
        { session },
      );
      await audit(
        req.user._id,
        'EXPENSE_CREATED',
        expense._id,
        {
          amountCents: input.amountCents,
          category: input.category,
          paymentMethod: input.paymentMethod,
        },
        session,
      );
      return expense;
    });
    res.status(201).json(result);
  });
  router.post('/close', async (req, res) => {
    const input = z
      .object({ countedCents: cents, note: text(500) })
      .strict()
      .parse(req.body);
    const result = await mongoose.connection.transaction(async (session) => {
      const cash = await CashSession.findOneAndUpdate(
        { status: 'OPEN' },
        { $inc: { revision: 1 } },
        { new: true, session },
      );
      if (!cash) throw new HttpError(409, 'No hay una caja abierta');
      const sales = await Sale.find({ cashSessionId: cash._id }).session(session);
      const expenses = await Expense.find({ cashSessionId: cash._id }).session(session);
      const summary = summarize(cash.openingCents, sales, expenses);
      Object.assign(cash, input, {
        status: 'CLOSED',
        closedBy: req.user._id,
        closedAt: new Date(),
        expectedCents: summary.expectedCents,
        differenceCents: input.countedCents - summary.expectedCents,
        salesTotalCents: summary.totalCents,
        cashSalesCents: summary.CASH,
        cardSalesCents: summary.CARD,
        transferSalesCents: summary.TRANSFER,
        salesCount: summary.count,
        expenseTotalCents: summary.expenseTotalCents,
        cashExpenseCents: summary.expensesByMethod.CASH,
        cardExpenseCents: summary.expensesByMethod.CARD,
        transferExpenseCents: summary.expensesByMethod.TRANSFER,
      });
      await cash.save({ session });
      await audit(
        req.user._id,
        'CASH_CLOSED',
        cash._id,
        { expectedCents: cash.expectedCents, differenceCents: cash.differenceCents },
        session,
      );
      return cash;
    });
    res.json(cashView(req.user, result));
  });
  return router;
}
