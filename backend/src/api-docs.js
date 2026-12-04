import { Router, static as serveStatic } from 'express';
import swaggerUi from 'swagger-ui-dist';
import { fileURLToPath } from 'node:url';
import { openapi } from './openapi.js';

export function apiDocsRoutes() {
  const router = Router({ strict: true });
  router.get('/openapi.json', (req, res) => res.json(openapi));
  router.get('/docs', (req, res) => res.redirect(302, `${req.baseUrl}/docs/`));
  router.get('/docs/', (req, res) =>
    res.type('html').send(`<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>9 de Julio · Swagger API</title><link rel="stylesheet" href="./assets/swagger-ui.css"></head>
<body><div id="swagger-ui"></div><script src="./assets/swagger-ui-bundle.js"></script><script src="./init.js"></script></body></html>`),
  );
  router.get('/docs/init.js', (req, res) =>
    res.sendFile(fileURLToPath(new URL('./swagger-init.js', import.meta.url))),
  );
  router.use(
    '/docs/assets',
    serveStatic(swaggerUi.getAbsoluteFSPath(), { index: false, redirect: false }),
  );
  return router;
}
