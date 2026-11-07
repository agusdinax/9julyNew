import { Router, json } from 'express';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { Product, ProductImage, Settings, User, Audit } from '../models.js';
import { prepareImages, saveImages, serveImage } from './product-images.js';
import { cents, text, id, audit, HttpError } from '../lib.js';
import { adminOnly, publicUser } from './auth.js';
import { roles } from '../permissions.js';
export const productSchema = z
  .object({
    name: text(100).min(2),
    description: text(500),
    category: text(60).min(2),
    priceCents: cents,
    unit: z.enum(['unidad', 'docena', 'kg']),
    active: z.boolean(),
    featured: z.boolean(),
    images: z.array(z.string().max(400000)).max(6).optional(),
  })
  .strict();
export const settingsSchema = z
  .object({
    businessName: text(100).min(2),
    tagline: text(160),
    description: text(1000),
    address: text(200),
    hours: text(200),
    phone: text(40),
    whatsapp: z.string().regex(/^\d{8,15}$|^$/, 'Usá código de país y número sin signos'),
    announcement: text(200),
  })
  .strict();
export function catalogRoutes() {
  const router = Router();
  router.get('/products', async (req, res) =>
    res.json(
      await Product.find({ deleted: { $ne: true } })
        .sort({ category: 1, name: 1 })
        .limit(1000),
    ),
  );
  router.get('/products/:id/images/:imageId', serveImage(false));
  router.post('/products', adminOnly, json({ limit: '3mb' }), async (req, res) => {
    const { images, ...input } = productSchema.parse(req.body);
    const prepared = await prepareImages(images);
    const product = await mongoose.connection.transaction(async (session) => {
      const [p] = await Product.create([input], { session });
      await saveImages(p, prepared, session);
      await p.save({ session });
      await audit(req.user._id, 'PRODUCT_CREATED', p._id, {}, session);
      return p;
    });
    res.status(201).json(product);
  });
  router.put('/products/:id', adminOnly, json({ limit: '3mb' }), async (req, res) => {
    const { images, ...input } = productSchema.parse(req.body);
    id.parse(req.params.id);
    const prepared = await prepareImages(images);
    const product = await mongoose.connection.transaction(async (session) => {
      const old = await Product.findOne({ _id: req.params.id, deleted: { $ne: true } }).session(
        session,
      );
      if (!old || old.deleted) throw new HttpError(404, 'Producto inexistente');
      const previousPriceCents = old.priceCents;
      Object.assign(old, input);
      await saveImages(old, prepared, session);
      await old.save({ session });
      await audit(
        req.user._id,
        'PRODUCT_UPDATED',
        old._id,
        { previousPriceCents, priceCents: input.priceCents },
        session,
      );
      return old;
    });
    res.json(product);
  });
  router.patch('/products/:id/status', adminOnly, async (req, res) => {
    id.parse(req.params.id);
    const input = z.object({ active: z.boolean() }).strict().parse(req.body);
    const product = await mongoose.connection.transaction(async (session) => {
      const p = await Product.findOneAndUpdate(
        { _id: req.params.id, deleted: { $ne: true } },
        input,
        { new: true, session },
      );
      if (!p) throw new HttpError(404, 'Producto inexistente');
      await audit(req.user._id, 'PRODUCT_STATUS_UPDATED', p._id, input, session);
      return p;
    });
    res.json(product);
  });
  router.delete('/products/:id', adminOnly, async (req, res) => {
    id.parse(req.params.id);
    await mongoose.connection.transaction(async (session) => {
      const p = await Product.findOneAndUpdate(
        { _id: req.params.id, deleted: { $ne: true } },
        { deleted: true, active: false, images: [] },
        { new: true, session },
      );
      if (!p) throw new HttpError(404, 'Producto inexistente');
      await ProductImage.deleteMany({ productId: p._id }).session(session);
      await audit(req.user._id, 'PRODUCT_DELETED', p._id, { name: p.name }, session);
    });
    res.json({ ok: true });
  });
  router.get('/settings', adminOnly, async (req, res) =>
    res.json(await Settings.findById('store')),
  );
  router.put('/settings', adminOnly, async (req, res) => {
    const input = settingsSchema.parse(req.body);
    const result = await mongoose.connection.transaction(async (session) => {
      const s = await Settings.findByIdAndUpdate('store', input, {
        new: true,
        upsert: true,
        session,
      });
      await audit(req.user._id, 'SETTINGS_UPDATED', 'store', {}, session);
      return s;
    });
    res.json(result);
  });
  router.get('/users', adminOnly, async (req, res) =>
    res.json((await User.find().sort({ name: 1 }).limit(200)).map(publicUser)),
  );
  router.post('/users', adminOnly, async (req, res) => {
    const { password, ...input } = z
      .object({
        name: text(100).min(2),
        email: z
          .string()
          .email()
          .max(254)
          .transform((s) => s.toLowerCase()),
        password: z
          .string()
          .min(12)
          .max(72)
          .refine((s) => Buffer.byteLength(s, 'utf8') <= 72, 'Máximo 72 bytes UTF-8'),
        role: z.enum(roles),
      })
      .strict()
      .parse(req.body);
    const passwordHash = await bcrypt.hash(password, 12);
    const result = await mongoose.connection.transaction(async (session) => {
      const [u] = await User.create([{ ...input, passwordHash }], { session });
      await audit(req.user._id, 'USER_CREATED', u._id, {}, session);
      return u;
    });
    res.status(201).json(publicUser(result));
  });
  router.patch('/users/:id', adminOnly, async (req, res) => {
    id.parse(req.params.id);
    const input = z.object({ active: z.boolean() }).strict().parse(req.body);
    if (String(req.user._id) === req.params.id)
      throw new HttpError(409, 'No podés desactivar tu propia cuenta');
    const u = await mongoose.connection.transaction(async (session) => {
      const user = await User.findByIdAndUpdate(req.params.id, input, { new: true, session });
      if (!user) throw new HttpError(404, 'Usuario inexistente');
      await audit(req.user._id, 'USER_UPDATED', user._id, input, session);
      return user;
    });
    res.json(publicUser(u));
  });
  router.get('/audit', adminOnly, async (req, res) =>
    res.json(await Audit.find().sort({ createdAt: -1 }).limit(100).populate('actorId', 'name')),
  );
  return router;
}
