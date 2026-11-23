import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { WeeklyMenu } from '../models.js';
import { audit, HttpError, text } from '../lib.js';
import { menuPdf } from './menu-pdf.js';

export const dateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => {
    const d = new Date(`${value}T12:00:00Z`);
    return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === value;
  }, 'Fecha inválida');
const weekSchema = dateSchema.refine(
  (value) => new Date(`${value}T12:00:00Z`).getUTCDay() === 1,
  'La semana debe comenzar un lunes',
);
export function weekOf(date) {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}
export function emptyMenu(weekStart) {
  return {
    weekStart,
    revision: 0,
    published: false,
    vegetarian: '',
    salads: '',
    notes: '',
    days: Array.from({ length: 6 }, (_, i) => {
      const d = new Date(`${weekStart}T12:00:00Z`);
      d.setUTCDate(d.getUTCDate() + i);
      return {
        date: d.toISOString().slice(0, 10),
        closed: false,
        closedLabel: 'Feriado',
        sandwiches: '',
        caloric: '',
        light: '',
      };
    }),
  };
}
const inputSchema = z
  .object({
    revision: z.number().int().nonnegative(),
    published: z.boolean(),
    vegetarian: text(600),
    salads: text(600),
    notes: text(300),
    days: z
      .array(
        z
          .object({
            date: dateSchema,
            closed: z.boolean(),
            closedLabel: text(40).min(1),
            sandwiches: text(240),
            caloric: text(240),
            light: text(240),
          })
          .strict(),
      )
      .length(6),
  })
  .strict()
  .refine(
    (menu) =>
      !menu.published ||
      menu.days.some(
        (d) =>
          !d.closed && (d.sandwiches || d.caloric || d.light || menu.vegetarian || menu.salads),
      ),
    'Completá al menos una opción antes de publicar',
  );
const view = (m) => ({
  weekStart: m.weekStart,
  revision: m.revision,
  published: m.published,
  days: m.days.map((d) => ({
    date: d.date,
    closed: d.closed,
    closedLabel: d.closedLabel,
    sandwiches: d.sandwiches,
    caloric: d.caloric,
    light: d.light,
  })),
  vegetarian: m.vegetarian,
  salads: m.salads,
  notes: m.notes,
});
export function publicMenuRoutes(config) {
  const router = Router();
  router.get('/menu', async (req, res) => {
    const today = new Intl.DateTimeFormat('en-CA', {
      timeZone: config.timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
    const m = await WeeklyMenu.findOne({ weekStart: weekOf(today), published: true });
    res.json({ today, menu: m ? view(m) : null });
  });
  return router;
}
export function menuRoutes() {
  const router = Router();
  router.get('/menus/:week', async (req, res) => {
    const week = weekSchema.parse(req.params.week);
    const menu = await WeeklyMenu.findOne({ weekStart: week });
    res.json(menu ? view(menu) : emptyMenu(week));
  });
  router.get('/menus', async (req, res) => {
    const query = z
      .object({ page: z.coerce.number().int().min(1).max(10000).default(1) })
      .strict()
      .parse(req.query);
    const [rows, total] = await Promise.all([
      WeeklyMenu.find()
        .select('weekStart published revision -_id')
        .sort({ weekStart: -1 })
        .skip((query.page - 1) * 12)
        .limit(12)
        .lean(),
      WeeklyMenu.countDocuments(),
    ]);
    res.json({ rows, total, page: query.page, pageSize: 12 });
  });
  router.put('/menus/:week', async (req, res) => {
    const week = weekSchema.parse(req.params.week);
    const input = inputSchema.parse(req.body);
    const expected = emptyMenu(week);
    if (input.days.some((d, i) => d.date !== expected.days[i].date))
      throw new HttpError(400, 'Los días deben corresponder a la semana, de lunes a sábado');
    const menu = await mongoose.connection.transaction(async (session) => {
      let m = await WeeklyMenu.findOne({ weekStart: week }).session(session);
      if ((m?.revision || 0) !== input.revision)
        throw new HttpError(
          409,
          'Otra persona modificó esta semana. Recargá el menú antes de guardar.',
        );
      if (!m) m = new WeeklyMenu({ weekStart: week });
      Object.assign(m, input, { revision: input.revision + 1, updatedBy: req.user._id });
      await m.save({ session });
      await audit(
        req.user._id,
        'WEEKLY_MENU_UPDATED',
        m._id,
        { weekStart: week, revision: m.revision, published: m.published },
        session,
      );
      return m;
    });
    res.json(view(menu));
  });
  router.delete('/menus/:week', async (req, res) => {
    const week = weekSchema.parse(req.params.week);
    const { revision } = z
      .object({ revision: z.number().int().positive() })
      .strict()
      .parse(req.body);
    await mongoose.connection.transaction(async (session) => {
      const menu = await WeeklyMenu.findOneAndDelete({ weekStart: week, revision }, { session });
      if (!menu) throw new HttpError(409, 'El menú cambió o ya fue eliminado. Recargá la semana.');
      await audit(
        req.user._id,
        'WEEKLY_MENU_DELETED',
        menu._id,
        { weekStart: week, revision },
        session,
      );
    });
    res.json(emptyMenu(week));
  });
  router.get('/menus/:week/pdf', async (req, res) => {
    const week = weekSchema.parse(req.params.week);
    const menu = await WeeklyMenu.findOne({ weekStart: week });
    if (!menu) throw new HttpError(404, 'Guardá el menú antes de descargarlo');
    const pdf = await menuPdf(view(menu));
    res.type('pdf').attachment(`menu-semana-${week}.pdf`).send(pdf);
  });
  return router;
}
