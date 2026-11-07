import express from 'express';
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
import { HttpError } from './lib.js';
import { productionRoutes } from './modules/production.js';
import { supplierRoutes } from './modules/suppliers.js';
export function createApp(config) {
  const app = express();
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    req.requestId = randomUUID();
    res.set('X-Request-ID', req.requestId);
    next();
  });
  app.use(
    helmet(),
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
      message: { message: 'Demasiadas solicitudes' },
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
  app.get('/api/health', (req, res) => {
    const ready = mongoose.connection.readyState === 1;
    res.status(ready ? 200 : 503).json({ status: ready ? 'ok' : 'unavailable' });
  });
  const auth = authModule(config);
  app.use('/api/auth', auth.router);
  app.use('/api/public', publicRoutes());
  app.use(
    '/api',
    auth.authenticate,
    productionRoutes(config),
    supplierRoutes(),
    (req, res, next) => {
      if (!['ADMIN', 'MOSTRADOR'].includes(req.user.role))
        throw new HttpError(403, 'Tu perfil solo permite administrar pedidos de tu sector');
      next();
    },
    catalogRoutes(),
    orderRoutes(config),
  );
  app.use('/api/cash', cashRoutes(config));
  app.use('/api/finance', financeRoutes(config));
  app.use((req, res) =>
    res.status(404).json({ message: 'Ruta inexistente', requestId: req.requestId }),
  );
  app.use((err, req, res, next) => {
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
    if (status >= 500)
      console.error(JSON.stringify({ requestId: req.requestId, type: err.name, code: err.code }));
    res.status(status).json({ message, requestId: req.requestId });
  });
  return app;
}
