import { z } from 'zod';
import { Audit, Product } from './models.js';
export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
export const rateLimitError = (message) => (req, res) =>
  res.status(429).json({ message, requestId: req.requestId });
export const id = z.string().regex(/^[a-f\d]{24}$/i, 'Identificador inválido');
export const cents = z.number().int().min(0).max(100_000_000);
export const text = (max = 200) => z.string().trim().max(max);
export const itemsSchema = z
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
      })
      .strict(),
  )
  .min(1)
  .max(100)
  .refine(
    (items) => new Set(items.map((i) => i.productId)).size === items.length,
    'No repetir productos',
  );
export const parse = (schema, value) => schema.parse(value);
export const audit = (actorId, action, targetId, details = {}, session) =>
  Audit.create(
    [{ actorId, action, targetId: String(targetId), details }],
    session ? { session } : {},
  );
export async function priceItems(items, session, { publicAccess = false } = {}) {
  const products = await Product.find({
    _id: { $in: items.map((i) => i.productId) },
    active: true,
    deleted: { $ne: true },
    ...(publicAccess ? { webVisible: { $ne: false } } : {}),
  }).session(session || null);
  return items.map((i) => {
    const p = products.find((p) => String(p._id) === i.productId);
    if (!p) throw new HttpError(409, 'Un producto ya no está disponible. Revisá el catálogo.');
    if (p.unit !== 'kg' && !Number.isInteger(i.quantity))
      throw new HttpError(400, 'Unidad y docena requieren cantidades enteras');
    return {
      productId: p._id,
      name: p.name,
      unit: p.unit,
      quantity: i.quantity,
      priceCents: p.priceCents,
      totalCents: Math.round(p.priceCents * i.quantity),
    };
  });
}
export function totalOf(items) {
  const total = items.reduce((sum, i) => sum + i.totalCents, 0);
  if (!Number.isSafeInteger(total) || total > 100_000_000)
    throw new HttpError(400, 'El total supera el límite por operación');
  return total;
}
export function summarize(openingCents, sales, expenses = []) {
  const totals = { CASH: 0, CARD: 0, TRANSFER: 0 };
  for (const sale of sales)
    totals[sale.paymentMethod] = (totals[sale.paymentMethod] || 0) + sale.totalCents;
  const expensesByMethod = { CASH: 0, CARD: 0, TRANSFER: 0 };
  for (const expense of expenses)
    expensesByMethod[expense.paymentMethod] =
      (expensesByMethod[expense.paymentMethod] || 0) + expense.amountCents;
  return {
    ...totals,
    totalCents: Object.values(totals).reduce((sum, value) => sum + value, 0),
    expectedCents: openingCents + totals.CASH - expensesByMethod.CASH,
    count: sales.length,
    expensesByMethod,
    expenseTotalCents: Object.values(expensesByMethod).reduce((sum, value) => sum + value, 0),
  };
}
