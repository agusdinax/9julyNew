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
import { expenseCategoryCode, requireExpenseCategory } from './expense-categories.js';
import { paymentCode, requirePayment, discountedTotal, paymentDiscount } from './payments.js';
import { cashView, pendingTodayFilter } from '../permissions.js';
import { cashReceipt } from '../cash-receipt.js';
const saleInput = z
  .object({
    idempotencyKey: z.string().uuid(),
    items: itemsSchema,
    manualAmountCents: cents.refine((n) => n > 0).optional(),
    paymentMethod: paymentCode,
    salesChannel: z.enum(['LOCAL', 'PEDIDOS_YA']).optional(),
    orderId: id.optional(),
    description: text(500).optional(),
  })
  .strict();

export function cashRoutes(config) {
  const router = Router();
  router.get('/current', async (req, res) => {
    const cash = await CashSession.findOne({ status: 'OPEN' }).lean();
    if (!cash)
      return res.json({
        session: null,
        sales: [],
        expenses: [],
        ...(req.user.role === 'ADMIN' ? { summary: summarize(0, []) } : {}),
      });
    const expenses = await Expense.find({ cashSessionId: cash._id })
      .select('-requestHash -idempotencyKey')
      .sort({ createdAt: -1 })
      .populate('createdBy', 'name')
      .lean();
    const sales = await Sale.find({ cashSessionId: cash._id })
      .select('-requestHash -idempotencyKey')
      .sort({ createdAt: -1 })
      .populate('createdBy', 'name')
      .lean();
    res.json({
      session: cashView(req.user, cash),
      sales: sales.slice(0, 1000),
      expenses,
      ...(req.user.role === 'ADMIN'
        ? { summary: summarize(cash.openingCents, sales, expenses) }
        : {}),
    });
  });
  router.get('/history', adminOnly, async (req, res) =>
    res.json(await CashSession.find({ status: 'CLOSED' }).sort({ closedAt: -1 }).limit(60)),
  );
  router.get('/history/:id', adminOnly, async (req, res) => {
    const cash = await CashSession.findOne({
      _id: id.parse(req.params.id),
      status: 'CLOSED',
    }).lean();
    if (!cash) throw new HttpError(404, 'Caja cerrada inexistente');
    const [expenses, sales] = await Promise.all([
      Expense.find({ cashSessionId: cash._id })
        .select('createdAt description category paymentMethod amountCents')
        .sort({ createdAt: -1, _id: -1 })
        .lean(),
      Sale.find({ cashSessionId: cash._id })
        .select(
          'createdAt items description paymentMethod totalCents subtotalCents discountPercent discountCents',
        )
        .sort({ createdAt: -1, _id: -1 })
        .lean(),
    ]);
    res.json({ expenses, sales });
  });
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
    const salesChannel =
      input.salesChannel || (input.description?.startsWith('Pedidos Ya:') ? 'PEDIDOS_YA' : 'LOCAL');
    if (input.orderId && salesChannel === 'PEDIDOS_YA')
      throw new HttpError(400, 'Un pedido web no puede registrarse como Pedidos Ya');
    if (
      input.items.some((i) => i.productId === '000000000000000000000001') &&
      (!input.manualAmountCents || input.orderId)
    )
      throw new HttpError(
        400,
        'La venta libre requiere monto positivo y no puede pertenecer a un pedido',
      );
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
      const payment = await requirePayment(input.paymentMethod, session);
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
        items = await priceItems(
          input.items.filter((i) => i.productId !== '000000000000000000000001'),
          session,
        );
        const manual = input.items.find((i) => i.productId === '000000000000000000000001');
        if (manual) {
          if (manual.quantity !== 1) throw new HttpError(400, 'La venta libre requiere cantidad 1');
          items.push({
            productId: manual.productId,
            name: 'Venta libre',
            unit: 'unidad',
            quantity: 1,
            priceCents: input.manualAmountCents,
            totalCents: input.manualAmountCents,
          });
        } else if (input.manualAmountCents)
          throw new HttpError(400, 'Falta el ítem de venta libre');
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
            ...discountedTotal(totalOf(items), paymentDiscount(payment, salesChannel)),
            paymentMethod: input.paymentMethod,
            salesChannel,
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
  router.patch('/sales/:id', adminOnly, async (req, res) => {
    id.parse(req.params.id);
    const input = z
      .object({
        revision: z.number().int().nonnegative(),
        description: text(500),
        paymentMethod: paymentCode,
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
      const sale = await Sale.findOne({
        _id: req.params.id,
        ...(req.user.role === 'ADMIN' ? {} : { createdBy: req.user._id }),
      }).session(session);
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
      const discountPercent =
        input.paymentMethod === sale.paymentMethod
          ? sale.discountPercent || 0
          : await requirePayment(input.paymentMethod, session).then((m) =>
              paymentDiscount(
                m,
                sale.salesChannel ||
                  (sale.description?.startsWith('Pedidos Ya:') ? 'PEDIDOS_YA' : 'LOCAL'),
              ),
            );
      if (
        input.items.some(
          (i) =>
            i.productId === '000000000000000000000001' && (i.quantity !== 1 || i.priceCents <= 0),
        )
      )
        throw new HttpError(400, 'La venta libre requiere monto positivo y cantidad 1');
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
        ...discountedTotal(totalOf(items), discountPercent),
        paymentMethod: input.paymentMethod,
        description: input.description,
        revision: input.revision + 1,
        updatedBy: req.user._id,
      });
      await sale.save({ session });
      if (sale.orderId)
        await Order.updateOne(
          { _id: sale.orderId },
          { $set: { items, totalCents: sale.subtotalCents } },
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
  router.patch('/expenses/:id', adminOnly, async (req, res) => {
    const expenseId = id.parse(req.params.id);
    const input = z
      .object({
        revision: z.number().int().nonnegative(),
        amountCents: cents.positive(),
        description: text(500).min(3),
        category: expenseCategoryCode,
        paymentMethod: paymentCode,
      })
      .strict()
      .parse(req.body);
    const result = await mongoose.connection.transaction(async (session) => {
      const expense = await Expense.findById(expenseId).session(session);
      if (!expense) throw new HttpError(404, 'Gasto inexistente');
      const cash = await CashSession.findOneAndUpdate(
        { _id: expense.cashSessionId, status: 'OPEN' },
        { $inc: { revision: 1 } },
        { new: true, session },
      );
      if (!cash) throw new HttpError(409, 'Solo se pueden editar gastos del turno abierto');
      if ((expense.revision || 0) !== input.revision)
        throw new HttpError(
          409,
          'El gasto fue modificado. Actualiz� el listado y volv� a abrirlo.',
        );
      if (input.paymentMethod !== expense.paymentMethod)
        await requirePayment(input.paymentMethod, session);
      if (input.category !== expense.category)
        await requireExpenseCategory(input.category, session);
      const before = {
        amountCents: expense.amountCents,
        description: expense.description,
        category: expense.category,
        paymentMethod: expense.paymentMethod,
        revision: expense.revision || 0,
      };
      Object.assign(expense, input, { revision: input.revision + 1, updatedBy: req.user._id });
      await expense.save({ session });
      await audit(
        req.user._id,
        'EXPENSE_UPDATED',
        expense._id,
        { before, after: { ...input, revision: expense.revision } },
        session,
      );
      return expense;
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
        category: expenseCategoryCode,
        paymentMethod: paymentCode,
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
      await requirePayment(input.paymentMethod, session);
      await requireExpenseCategory(input.category, session);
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
      cash.closingReceipt = cashReceipt(cash, sales, expenses, req.user.name, config.timezone);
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
    res.json({ ...cashView(req.user, result.toObject()), closingReceipt: result.closingReceipt });
  });
  return router;
}
