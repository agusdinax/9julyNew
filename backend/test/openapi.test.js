import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import request from 'supertest';
import SwaggerParser from '@apidevtools/swagger-parser';
import { createApp } from '../src/app.js';
import { openapi } from '../src/openapi.js';
import { authModule } from '../src/modules/auth.js';
import { catalogRoutes } from '../src/modules/catalog.js';
import { publicRoutes, orderRoutes } from '../src/modules/orders.js';
import { cashRoutes } from '../src/modules/cash.js';
import { financeRoutes } from '../src/modules/finance.js';
import { menuRoutes, publicMenuRoutes } from '../src/modules/menus.js';
import { productionRoutes } from '../src/modules/production.js';
import { supplierRoutes } from '../src/modules/suppliers.js';
import { roleRoutes } from '../src/modules/roles.js';
import { paymentRoutes } from '../src/modules/payments.js';
import { expenseCategoryRoutes } from '../src/modules/expense-categories.js';
import { Product } from '../src/models.js';

const origin = 'http://localhost:5174';
const config = {
  origins: [origin],
  secret: 'test-only-secret-at-least-thirty-two-characters',
  timezone: 'America/Argentina/Buenos_Aires',
  production: false,
};

test('OpenAPI validates and documents every registered API operation exactly once', async () => {
  await SwaggerParser.validate(structuredClone(openapi));
  const routers = [
    ['/auth', authModule(config).router],
    ['/public', publicRoutes()],
    ['/public', publicMenuRoutes(config)],
    ['', catalogRoutes()],
    ['', orderRoutes(config)],
    ['/cash', cashRoutes(config)],
    ['/finance', financeRoutes(config)],
    ['', menuRoutes()],
    ['', productionRoutes(config)],
    ['', supplierRoutes()],
    ['', roleRoutes()],
    ['', paymentRoutes()],
    ['', expenseCategoryRoutes()],
  ];
  const actual = ['get /health'];
  for (const [prefix, router] of routers) {
    for (const { route } of router.stack) {
      if (!route) continue;
      for (const method of Object.keys(route.methods))
        actual.push(`${method} ${prefix}${route.path.replace(/:(\w+)/g, '{$1}')}`);
    }
  }
  const documented = Object.entries(openapi.paths).flatMap(([path, methods]) =>
    Object.keys(methods).map((method) => `${method} ${path}`),
  );
  assert.deepEqual(documented.sort(), actual.sort());
  const ids = Object.values(openapi.paths).flatMap((methods) =>
    Object.values(methods).map((op) => op.operationId),
  );
  assert.equal(new Set(ids).size, ids.length);
});

test('Swagger serves locally, respects CSP and is available without database or session', async () => {
  const app = createApp(config);
  const redirect = await request(app).get('/api/docs').expect(302);
  assert.equal(redirect.headers.location, '/api/docs/');
  const html = await request(app).get('/api/docs/').expect(200);
  assert.match(html.text, /swagger-ui-bundle.js/);
  assert.match(html.headers['content-security-policy'], /script-src 'self'/);
  assert.doesNotMatch(html.headers['content-security-policy'], /upgrade-insecure-requests/);
  for (const asset of ['assets/swagger-ui.css', 'assets/swagger-ui-bundle.js', 'init.js'])
    await request(app).get(`/api/docs/${asset}`).expect(200);
  const spec = await request(app).get('/api/openapi.json').expect(200);
  assert.deepEqual(spec.body, JSON.parse(JSON.stringify(openapi)));
  const prod = await request(createApp({ ...config, production: true }))
    .get('/api/docs/')
    .expect(200);
  assert.match(prod.headers['content-security-policy'], /upgrade-insecure-requests/);
});

test('errors keep a consistent JSON envelope and request ID', async () => {
  const app = createApp(config);
  const cases = [
    request(app).get('/api/products'),
    request(app).post('/api/auth/login').send({}),
    request(app).post('/api/auth/login').set('Origin', origin).send({}),
    request(app)
      .post('/api/auth/login')
      .set('Origin', origin)
      .set('Content-Type', 'application/json')
      .send('{'),
    request(app)
      .post('/api/auth/login')
      .set('Origin', origin)
      .send({ password: 'x'.repeat(70000) }),
    request(app).get('/not-a-route'),
  ];
  for (const [index, status] of [401, 403, 400, 400, 413, 404].entries()) {
    const response = await cases[index].expect(status);
    assert.equal(response.body.requestId, response.headers['x-request-id']);
    assert.equal(typeof response.body.message, 'string');
    assert.deepEqual(Object.keys(response.body).sort(), ['message', 'requestId']);
  }
  // Malformed logins exercise the real limiter without needing MongoDB.
  let limited;
  for (let i = 0; i < 16; i++)
    limited = await request(app).post('/api/auth/login').set('Origin', origin).send({});
  assert.equal(limited.status, 429);
  assert.equal(limited.body.requestId, limited.headers['x-request-id']);
  assert.ok(limited.headers['retry-after']);
});

test('Swagger applies CSRF only to local writes and clears it after logout/401', async () => {
  let options;
  vm.runInNewContext(await readFile(new URL('../src/swagger-init.js', import.meta.url), 'utf8'), {
    window: { location: { href: `${origin}/api/docs/` } },
    URL,
    SwaggerUIBundle: (value) => {
      options = value;
    },
  });
  const send = (method, url = `${origin}/api/products`) =>
    options.requestInterceptor({ method, url, headers: {} });
  options.responseInterceptor({
    url: `${origin}/api/auth/login`,
    status: 200,
    obj: { csrfToken: 'secret-token' },
  });
  assert.equal(send('POST').headers['X-CSRF-Token'], 'secret-token');
  assert.equal(send('GET').headers['X-CSRF-Token'], undefined);
  assert.equal(send('POST', 'https://example.com/api/products').headers['X-CSRF-Token'], undefined);
  assert.equal(send('POST', `${origin}/outside`).headers['X-CSRF-Token'], undefined);
  options.responseInterceptor({ url: `${origin}/api/auth/logout`, status: 200 });
  assert.equal(send('POST').headers['X-CSRF-Token'], undefined);
  options.responseInterceptor({
    url: `${origin}/api/auth/me`,
    status: 200,
    obj: { csrfToken: 'new-token' },
  });
  assert.equal(send('PATCH').headers['X-CSRF-Token'], 'new-token');
  options.responseInterceptor({ url: `${origin}/api/products`, status: 401 });
  assert.equal(send('POST').headers['X-CSRF-Token'], undefined);
});

test('unexpected failures return 500 without exposing internal details', async (t) => {
  t.mock.method(Product, 'find', () => {
    throw new Error('internal database details');
  });
  t.mock.method(console, 'error', () => {});
  const response = await request(createApp(config)).get('/api/public/catalog').expect(500);
  assert.equal(response.body.message, 'No se pudo completar la operación');
  assert.equal(response.body.requestId, response.headers['x-request-id']);
  assert.doesNotMatch(JSON.stringify(response.body), /internal database details|stack/);
});
