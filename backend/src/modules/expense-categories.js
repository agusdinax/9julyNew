import { Router } from 'express';
import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import { z } from 'zod';
import { Settings } from '../models.js';
import { text, audit, HttpError } from '../lib.js';
import { adminOnly } from './auth.js';

export const defaultExpenseCategories = Object.entries({
  DAILY: 'Gasto diario',
  SUPPLIER: 'Pago a proveedor',
  SERVICES: 'Servicios',
  SALARY: 'Sueldos',
  RENT: 'Alquiler',
  TAX: 'Impuestos',
  MAINTENANCE: 'Mantenimiento',
  OTHER: 'Otro gasto',
}).map(([code, label]) => ({ code, label, active: true }));
export const expenseCategoryCode = z
  .string()
  .regex(/^(DAILY|SUPPLIER|SERVICES|SALARY|RENT|TAX|MAINTENANCE|OTHER|EXP_[a-f0-9-]{36})$/);

export async function requireExpenseCategory(code, session) {
  const settings = await Settings.findById('store').session(session || null);
  if (
    !(settings?.expenseCategories || defaultExpenseCategories).some(
      (c) => c.code === code && c.active && !c.deleted,
    )
  )
    throw new HttpError(
      409,
      'El tipo de gasto ya no está visible. Actualizá la lista y elegí otro.',
    );
}

export function expenseCategoryRoutes() {
  const router = Router();
  router.get('/expense-categories', async (req, res) => {
    const settings = await Settings.findById('store');
    res.json(settings?.expenseCategories || defaultExpenseCategories);
  });
  async function change(req, res, add, remove = false) {
    const input = remove
      ? {}
      : (add
          ? z.object({ label: text(60).min(2) }).strict()
          : z
              .object({ label: text(60).min(2).optional(), active: z.boolean().optional() })
              .strict()
              .refine(
                (value) => value.label !== undefined || value.active !== undefined,
                'Indicá un cambio',
              )
        ).parse(req.body);
    const result = await mongoose.connection.transaction(async (session) => {
      const settings = await Settings.findById('store').session(session);
      if (!settings) throw new HttpError(409, 'Primero configurá el comercio');
      const categories = (settings.expenseCategories || defaultExpenseCategories).map((c) => ({
        code: c.code,
        label: c.label,
        active: c.active,
        deleted: c.deleted || false,
      }));
      if (
        input.label &&
        categories.some(
          (c) =>
            !c.deleted &&
            c.code !== (add ? '' : req.params.code) &&
            c.label.toLocaleLowerCase('es') === input.label.toLocaleLowerCase('es'),
        )
      )
        throw new HttpError(409, 'Ya existe ese tipo de gasto; podés volver a mostrarlo');
      if (add) {
        if (categories.filter((item) => !item.deleted).length >= 100)
          throw new HttpError(400, 'Máximo 100 tipos de gasto');
        categories.push({ code: 'EXP_' + randomUUID(), label: input.label, active: true });
      } else {
        const category = categories.find((c) => c.code === req.params.code && !c.deleted);
        if (!category) throw new HttpError(404, 'Tipo de gasto inexistente');
        Object.assign(category, remove ? { active: false, deleted: true } : input);
        if (!categories.some((c) => c.active && !c.deleted))
          throw new HttpError(400, 'Debe quedar al menos un tipo de gasto visible');
      }
      settings.expenseCategories = categories;
      await settings.save({ session });
      await audit(req.user._id, 'EXPENSE_CATEGORIES_UPDATED', 'store', { categories }, session);
      return categories;
    });
    res.status(add ? 201 : 200).json(result);
  }
  router.post('/expense-categories', adminOnly, (req, res) => change(req, res, true));
  router.patch('/expense-categories/:code', adminOnly, (req, res) => change(req, res, false));
  router.delete('/expense-categories/:code', adminOnly, (req, res) =>
    change(req, res, false, true),
  );
  return router;
}
