import { Router } from 'express';
import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import { z } from 'zod';
import { AccessRole, User } from '../models.js';
import { roles, accessSections, normalizeRole } from '../permissions.js';
import { builtinRole, getRole, lockAssignableRole, roleNameKey } from '../access-roles.js';
import { adminOnly } from './auth.js';
import { audit, HttpError } from '../lib.js';
const inputSchema = z
  .object({
    name: z.string().trim().min(2).max(80),
    permissions: z.array(z.enum(accessSections)).max(accessSections.length),
    zones: z.array(z.enum(roles)).max(roles.length),
  })
  .strict();
export function roleRoutes() {
  const router = Router();
  router.use('/roles', adminOnly);
  router.get('/roles', async (req, res) => {
    const stored = await AccessRole.find().sort({ name: 1 }).lean();
    res.json(
      [
        ...roles.map((key) =>
          key === 'ADMIN'
            ? builtinRole(key)
            : stored.find((r) => r._id === key) || builtinRole(key),
        ),
        ...stored.filter((r) => !roles.includes(r._id)),
      ].filter((role) => !role.deleted),
    );
  });
  const save = async (req, res, create) => {
    const key = create ? 'ROLE_' + randomUUID() : normalizeRole(req.params.id);
    if (key === 'ADMIN')
      throw new HttpError(403, 'El rol administrador está preconfigurado y protegido');
    const input = inputSchema.parse(req.body);
    const normalized = roleNameKey(input.name);
    const existingBuiltins = await Promise.all(
      roles.filter((id) => id !== key).map((id) => getRole(id)),
    );
    if (
      existingBuiltins.some((role) => role && roleNameKey(role.name) === normalized) ||
      normalized === 'admin'
    )
      throw new HttpError(409, 'Ya existe un rol con ese nombre');
    const result = await mongoose.connection.transaction(async (session) => {
      if (!create) {
        if (!(await getRole(key, session))) throw new HttpError(404, 'Rol inexistente');
        await lockAssignableRole(key, session);
      }
      const role = await AccessRole.findByIdAndUpdate(
        key,
        { ...input, nameKey: normalized },
        { upsert: create, new: true, runValidators: true, session },
      );
      await audit(req.user._id, create ? 'ROLE_CREATED' : 'ROLE_UPDATED', key, input, session);
      return role;
    });
    res.status(create ? 201 : 200).json(result);
  };
  router.post('/roles', (req, res) => save(req, res, true));
  router.patch('/roles/:id', (req, res) => save(req, res, false));
  router.delete('/roles/:id', async (req, res) => {
    const key = normalizeRole(req.params.id);
    if (key === 'ADMIN')
      throw new HttpError(403, 'El rol administrador está preconfigurado y protegido');
    await mongoose.connection.transaction(async (session) => {
      if (!(await getRole(key, session))) throw new HttpError(404, 'Rol inexistente');
      const role = await lockAssignableRole(key, session);
      const assigned = await User.countDocuments({
        role: key === 'MOSTRADOR' ? { $in: ['MOSTRADOR', 'CAJERO'] } : key,
      }).session(session);
      if (assigned)
        throw new HttpError(
          409,
          `El rol tiene ${assigned} usuario(s) asignado(s). Reasignalos desde Equipo antes de eliminarlo, incluidos los desactivados.`,
        );
      await AccessRole.updateOne(
        { _id: key },
        { $set: { deleted: true, nameKey: 'deleted:' + key } },
        { session },
      );
      await audit(req.user._id, 'ROLE_DELETED', key, { name: role.name }, session);
    });
    res.json({ ok: true });
  });
  return router;
}
