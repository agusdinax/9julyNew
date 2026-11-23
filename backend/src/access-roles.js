import { AccessRole } from './models.js';
import { roles, normalizeRole, defaultPermissions } from './permissions.js';
import { HttpError } from './lib.js';
export const roleNames = {
  ADMIN: 'Administración',
  MOSTRADOR: 'Mostrador',
  COCINA: 'Cocina',
  CUADRA: 'Cuadra',
  PASTELERIA: 'Pastelería',
  SANDWICHERIA: 'Sandwichería',
};
export const builtinRole = (key) =>
  roles.includes(key)
    ? {
        _id: key,
        name: roleNames[key],
        permissions: defaultPermissions(key),
        zones: ['ADMIN', 'MOSTRADOR'].includes(key) ? roles : [key],
        locked: key === 'ADMIN',
      }
    : null;
export const roleNameKey = (name) =>
  name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
export async function getRole(key, session = null) {
  key = normalizeRole(key);
  if (key === 'ADMIN') return builtinRole(key);
  const stored = await AccessRole.findById(key).session(session).lean();
  return stored ? (stored.deleted ? null : stored) : builtinRole(key);
}
// Assignments, edits and deletion write the same role inside their transaction.
// This prevents a concurrent assignment from leaving a user with a deleted role.
export async function lockAssignableRole(key, session) {
  key = normalizeRole(key);
  if (key === 'ADMIN') throw new HttpError(400, 'El administrador está protegido');
  const builtin = builtinRole(key);
  if (builtin) {
    const { locked, ...fields } = builtin;
    await AccessRole.updateOne(
      { _id: key },
      { $setOnInsert: { ...fields, nameKey: roleNameKey(fields.name) } },
      { upsert: true, session },
    );
  }
  const role = await AccessRole.findOneAndUpdate(
    { _id: key, deleted: { $ne: true } },
    { $inc: { revision: 1 } },
    { new: true, session },
  );
  if (!role) throw new HttpError(400, 'Elegí un rol existente');
  return role;
}
export async function resolveUser(user) {
  const value = user.toObject ? user.toObject() : user;
  const role = await getRole(value.role);
  return {
    ...value,
    role: normalizeRole(value.role),
    roleName: role?.name || 'Rol no disponible',
    permissions: role?.permissions || [],
    zones: role?.zones || [],
  };
}
