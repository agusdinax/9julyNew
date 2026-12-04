import express from 'express';
import { roleRoutes } from './modules/roles.js';
import { hasAccess } from './permissions.js';
import { paymentRoutes } from './modules/payments.js';
import { expenseCategoryRoutes } from './modules/expense-categories.js';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import { ZodError } from 'zod';
import { rateLimit } from 'express-rate-limit';
import { authModule } from './modules/auth.js';
import { catalogRoutes } from './modules/catalog.js';
import { publicRoutes, orderRoutes } from './modules/orders.js';
import { cashRoutes } from './modules/cash.js';
import { financeRoutes } from './modules/finance.js';
import { HttpError, rateLimitError } from './lib.js';
import { apiDocsRoutes } from './api-docs.js';
import { productionRoutes } from './modules/production.js';
import { supplierRoutes } from './modules/suppliers.js';
import { menuRoutes, publicMenuRoutes } from './modules/menus.js';
export function createApp(config) {
  const app = express();
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    req.requestId = randomUUID();
    res.set('X-Request-ID', req.requestId);
    next();
  });
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: { upgradeInsecureRequests: config.production ? [] : null },
      },
    }),
    cors({ origin: config.origins, credentials: true }),
    express.json({
      limit: '64kb',
      type: (req) =>
        req.is('application/json') &&
        !(
          /^\/api\/products(?:\/[a-f\d]{24})?$/i.test(req.path) &&
          ['POST', 'PUT'].includes(req.method)
        ),
    }),
    cookieParser(),
  );
  app.use(
    '/api',
    rateLimit({
      windowMs: 60 * 1000,
      limit: 240,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
      handler: rateLimitError('Demasiadas solicitudes'),
    }),
  );
  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (
      !['GET', 'HEAD', 'OPTIONS'].includes(req.method) &&
      !config.origins.includes(req.get('Origin'))
    )
      throw new HttpError(403, 'Origen no permitido');
    next();
  });
  app.use('/api', apiDocsRoutes());
  app.get('/api/health', (req, res) => {
    const ready = mongoose.connection.readyState === 1;
    res.status(ready ? 200 : 503).json({ status: ready ? 'ok' : 'unavailable' });
  });
  const auth = authModule(config);
  app.use('/api/auth', auth.router);
  app.use('/api/public', publicRoutes());
  app.use('/api/public', publicMenuRoutes(config));
  app.use(
    '/api',
    auth.authenticate,
    (req, res, next) => {
      const root = req.path.split('/')[1];
      const section = {
        'production-orders': 'production',
        'supplier-orders': 'suppliers',
        menus: 'menu',
        cash: 'cash',
        orders: 'orders',
      }[root];
      let allowed = !section || hasAccess(req.user, section);
      if (root === 'products')
        allowed =
          hasAccess(req.user, 'products') || (req.method === 'GET' && hasAccess(req.user, 'cash'));
      if (['payment-methods', 'expense-categories'].includes(root))
        allowed =
          req.user.role === 'ADMIN' || (req.method === 'GET' && hasAccess(req.user, 'cash'));
      if (['users', 'roles', 'settings', 'audit', 'finance', 'inquiries'].includes(root))
        allowed = req.user.role === 'ADMIN';
      if (!allowed) throw new HttpError(403, 'Tu perfil no tiene acceso a esta sección');
      next();
    },
    roleRoutes(),
    menuRoutes(),
    productionRoutes(config),
    supplierRoutes(),
    paymentRoutes(),
    expenseCategoryRoutes(),
    catalogRoutes(),
    orderRoutes(config),
  );
  app.use('/api/cash', cashRoutes(config));
  app.use('/api/finance', financeRoutes(config));
  app.use((req, res) =>
    res.status(404).json({ message: 'Ruta inexistente', requestId: req.requestId }),
  );
  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    let status = err.status || 500;
    let message = status < 500 ? err.message : 'No se pudo completar la operación';
    if (err instanceof ZodError) {
      status = 400;
      message = err.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    }
    if (err.code === 11000) {
      status = 409;
      message = 'El registro ya existe o la operación ya fue realizada';
    }
    if (err.type === 'entity.parse.failed') {
      status = 400;
      message = 'JSON inválido';
    }
    if (err.type === 'entity.too.large') {
      status = 413;
      message = 'El cuerpo de la solicitud supera el tamaño permitido';
    }
    if (status >= 500)
      console.error(JSON.stringify({ requestId: req.requestId, type: err.name, code: err.code }));
    res.status(status).json({ message, requestId: req.requestId });
  });
  return app;
}
