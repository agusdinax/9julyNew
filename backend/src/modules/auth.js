import { Router } from 'express';
import { randomBytes, createHmac, timingSafeEqual } from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { resolveUser } from '../access-roles.js';
import { User } from '../models.js';
import { HttpError, rateLimitError } from '../lib.js';
import { normalizeRole, userPermissions, userZones } from '../permissions.js';
export const publicUser = (user) => ({
  _id: user._id,
  name: user.name,
  email: user.email,
  username: user.username,
  role: normalizeRole(user.role),
  roleName: user.roleName,
  active: user.active,
  permissions: userPermissions(user),
  zones: userZones(user),
});
export function authModule(config) {
  const router = Router();
  const csrf = (token) => createHmac('sha256', config.secret).update(token).digest('hex');
  const cookieOptions = {
    httpOnly: true,
    secure: config.production,
    sameSite: 'strict',
    path: '/api',
    maxAge: 8 * 60 * 60 * 1000,
  };
  const authenticate = async (req, res, next) => {
    const token = req.cookies.session;
    let payload;
    try {
      payload = jwt.verify(token, config.secret, {
        algorithms: ['HS256'],
        issuer: '9julio',
        audience: 'panel',
      });
    } catch {
      throw new HttpError(401, 'Iniciá sesión para continuar');
    }
    const user = await User.findById(payload.sub);
    if (!user?.active) throw new HttpError(401, 'La sesión no está disponible');
    if ((payload.sessionVersion || 0) !== (user.sessionVersion || 0))
      throw new HttpError(401, 'La contraseña cambió. Iniciá sesión nuevamente.');
    req.user = await resolveUser(user);
    req.user.role = normalizeRole(user.role);
    req.csrfToken = csrf(token);
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
      const received = req.get('X-CSRF-Token') || '';
      if (
        !/^[a-f0-9]{64}$/.test(received) ||
        !timingSafeEqual(Buffer.from(received), Buffer.from(req.csrfToken))
      )
        throw new HttpError(403, 'Token de seguridad inválido. Actualizá la página.');
    }
    next();
  };
  router.post(
    '/login',
    rateLimit({
      windowMs: 15 * 60 * 1000,
      limit: 15,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
      handler: rateLimitError('Demasiados intentos. Probá más tarde.'),
    }),
    async (req, res) => {
      const input = z
        .object({
          identifier: z.string().trim().min(1).max(254).toLowerCase().optional(),
          email: z.string().trim().email().max(254).toLowerCase().optional(),
          password: z.string().min(1).max(72),
        })
        .strict()
        .refine(
          (value) => Boolean(value.identifier) !== Boolean(value.email),
          'Ingresá usuario o email',
        )
        .parse(req.body);
      const identifier = input.identifier || input.email;
      const user = await User.findOne(
        identifier.includes('@') ? { email: identifier } : { username: identifier },
      ).select('+passwordHash');
      // Always perform bcrypt work, including unknown users.
      const valid = await bcrypt.compare(
        input.password,
        user?.passwordHash || '$2b$12$C6UzMDM.H6dfI/f/IKcEe.0yZrYcKJDm8cUCO/E1Zl3ZQzr3l0yQq',
      );
      if (!valid || !user?.active) throw new HttpError(401, 'Usuario o contraseña incorrectos');
      const token = jwt.sign(
        { jti: randomBytes(16).toString('hex'), sessionVersion: user.sessionVersion || 0 },
        config.secret,
        {
          subject: String(user._id),
          expiresIn: '8h',
          issuer: '9julio',
          audience: 'panel',
          algorithm: 'HS256',
        },
      );
      res
        .cookie('session', token, cookieOptions)
        .json({ user: publicUser(await resolveUser(user)), csrfToken: csrf(token) });
    },
  );
  router.get('/me', authenticate, (req, res) =>
    res.json({ user: publicUser(req.user), csrfToken: req.csrfToken }),
  );
  router.post('/logout', authenticate, (req, res) =>
    res.clearCookie('session', { ...cookieOptions, maxAge: undefined }).json({ ok: true }),
  );
  return { router, authenticate };
}
export const adminOnly = (req, res, next) => {
  if (req.user.role !== 'ADMIN') throw new HttpError(403, 'Esta acción requiere un administrador');
  next();
};
