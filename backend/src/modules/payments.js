import { Router } from 'express';
import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import { z } from 'zod';
import { Settings } from '../models.js';
import { text, audit, HttpError } from '../lib.js';
import { adminOnly } from './auth.js';
export const defaultPayments = [
  { code: 'CASH', label: 'Efectivo', active: true },
  { code: 'CARD', label: 'Tarjeta', active: true },
  { code: 'TRANSFER', label: 'Transferencia', active: true },
];
export const paymentCode = z.string().regex(/^(CASH|CARD|TRANSFER|PAY_[a-f0-9-]{36})$/);
export async function requirePayment(code, session) {
  const settings = await Settings.findById('store').session(session || null);
  const method = (settings?.paymentMethods || defaultPayments).find(
    (m) => m.code === code && m.active && !m.deleted,
  );
  if (!method)
    throw new HttpError(409, 'El medio de pago ya no está disponible. Actualizá la página.');
  return method;
}
export function discountedTotal(subtotalCents, discountPercent = 0) {
  const discountCents = Math.round((subtotalCents * Math.round(discountPercent * 100)) / 10000);
  return {
    subtotalCents,
    discountPercent,
    discountCents,
    totalCents: subtotalCents - discountCents,
  };
}
export function paymentDiscount(method, channel = 'LOCAL') {
  return method.discountEnabled && (channel !== 'PEDIDOS_YA' || method.discountPedidosYa)
    ? method.discountPercent || 0
    : 0;
}
export function paymentRoutes() {
  const router = Router();
  router.get('/payment-methods', async (req, res) => {
    const settings = await Settings.findById('store');
    res.json(settings?.paymentMethods || defaultPayments);
  });
  async function change(req, res, add, remove = false) {
    const input = remove
      ? {}
      : (add
          ? z.object({ label: text(40).min(2) }).strict()
          : z
              .object({
                label: text(40).min(2).optional(),
                active: z.boolean().optional(),
                discountEnabled: z.boolean().optional(),
                discountPedidosYa: z.boolean().optional(),
                discountPercent: z.number().min(0).max(100).multipleOf(0.01).optional(),
              })
              .strict()
              .refine((value) => Object.keys(value).length > 0, 'Indicá un cambio')
        ).parse(req.body);
    const result = await mongoose.connection.transaction(async (session) => {
      const settings = await Settings.findById('store').session(session);
      if (!settings) throw new HttpError(409, 'Primero configurá el comercio');
      const methods = (settings.paymentMethods || defaultPayments).map((m) => ({
        code: m.code,
        label: m.label,
        active: m.active,
        deleted: m.deleted || false,
        discountEnabled: m.discountEnabled || false,
        discountPedidosYa: m.discountPedidosYa || false,
        discountPercent: m.discountPercent || 0,
      }));
      if (
        input.label &&
        methods.some(
          (m) =>
            !m.deleted &&
            m.code !== (add ? '' : req.params.code) &&
            m.label.toLocaleLowerCase('es') === input.label.toLocaleLowerCase('es'),
        )
      )
        throw new HttpError(409, 'Ya existe ese medio de pago');
      if (add) {
        if (methods.filter((item) => !item.deleted).length >= 50)
          throw new HttpError(400, 'Máximo 50 medios de pago');
        methods.push({ code: 'PAY_' + randomUUID(), label: input.label, active: true });
      } else {
        const method = methods.find((m) => m.code === req.params.code && !m.deleted);
        if (!method) throw new HttpError(404, 'Medio de pago inexistente');
        Object.assign(method, remove ? { active: false, deleted: true } : input);
        if (method.discountEnabled && !method.discountPercent)
          throw new HttpError(400, 'Indicá un porcentaje mayor a cero para activar el descuento');
        if (!methods.some((m) => m.active && !m.deleted))
          throw new HttpError(400, 'Debe quedar al menos un medio de pago disponible');
      }
      settings.paymentMethods = methods;
      await settings.save({ session });
      await audit(req.user._id, 'PAYMENT_METHODS_UPDATED', 'store', { methods }, session);
      return methods;
    });
    res.status(add ? 201 : 200).json(result);
  }
  router.post('/payment-methods', adminOnly, (req, res) => change(req, res, true));
  router.patch('/payment-methods/:code', adminOnly, (req, res) => change(req, res, false));
  router.delete('/payment-methods/:code', adminOnly, (req, res) => change(req, res, false, true));
  return router;
}
