import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { createApp } from '../src/app.js';
import { seed } from '../src/seed.js';
import { User, AccessRole, Audit, initModels } from '../src/models.js';
import { localMongoBinary } from '../../scripts/mongo-options.mjs';
const origin = 'http://localhost:5174';
let mongo, app, admin, token;
const login = (body) => request(app).post('/api/auth/login').set('Origin', origin).send(body);
const mutate = (method, path, body) =>
  admin[method](`/api${path}`).set('Origin', origin).set('X-CSRF-Token', token).send(body);
before(
  async () => {
    mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 }, binary: localMongoBinary });
    await mongoose.connect(mongo.getUri());
    await seed({ password: '1234' });
    // Simulate an existing installation's non-sparse unique email index.
    await User.collection.createIndex({ email: 1 }, { unique: true, name: 'email_1' });
    await initModels();
    assert.equal(
      (await User.collection.indexes()).some((i) => i.name === 'email_1'),
      false,
    );
    app = createApp({
      secret: 'test-only-secret-which-is-longer-than-thirty-two-characters',
      origins: [origin],
      production: false,
      timezone: 'America/Argentina/Buenos_Aires',
    });
    admin = request.agent(app);
    const r = await admin
      .post('/api/auth/login')
      .set('Origin', origin)
      .send({ identifier: ' ADMIN ', password: '1234' });
    assert.equal(r.status, 200);
    token = r.body.csrfToken;
  },
  { timeout: 240000 },
);
after(async () => {
  await mongoose.disconnect();
  if (mongo) await mongo.stop();
});
test('aliases, optional email, password minimum and existing accounts', async () => {
  const create = (body) =>
    mutate('post', '/users', { name: 'Persona', role: 'MOSTRADOR', password: '1234', ...body });
  const first = await create({ username: ' Uno ', email: '' });
  assert.equal(first.status, 201);
  assert.equal(first.body.username, 'uno');
  assert.equal(first.body.passwordHash, undefined);
  assert.equal((await create({ username: 'dos' })).status, 201);
  assert.equal((await create({ username: 'UNO' })).status, 409);
  assert.equal((await create({ username: 'corto', password: '123' })).status, 400);
  assert.equal((await create({ username: 'bad@alias' })).status, 400);
  assert.equal((await create({ username: 'invalid-email', email: 'bad' })).status, 400);
  assert.equal((await login({ identifier: 'UNO', password: '1234' })).status, 200);
  assert.equal((await login({ identifier: 'uno', password: 'wrong' })).status, 401);
  assert.equal((await login({ identifier: 'missing', password: '1234' })).status, 401);
  const legacy = await create({ email: 'legacy@test.com' });
  assert.equal(legacy.status, 201);
  assert.equal((await login({ email: 'legacy@test.com', password: '1234' })).status, 200);
  assert.equal(
    (await mutate('patch', `/users/${legacy.body._id}`, { username: 'legacy' })).status,
    200,
  );
  assert.equal((await login({ identifier: 'legacy', password: '1234' })).status, 200);
  assert.equal(
    (await mutate('patch', `/users/${first.body._id}`, { email: ' Uno@Test.com ' })).status,
    200,
  );
  assert.equal((await login({ identifier: 'UNO@test.com', password: '1234' })).status, 200);
  assert.equal((await create({ username: 'tres', email: 'uno@test.com' })).status, 409);
  assert.equal((await mutate('patch', `/users/${first.body._id}`, { email: '' })).status, 200);
  assert.equal((await login({ identifier: 'uno@test.com', password: '1234' })).status, 401);
  assert.equal((await mutate('patch', `/users/${first.body._id}`, { active: false })).status, 200);
  assert.equal((await login({ identifier: 'uno', password: '1234' })).status, 401);
  const me = (await admin.get('/api/auth/me')).body.user;
  assert.equal(
    (await mutate('patch', `/users/${me._id}`, { username: 'administrator' })).status,
    200,
  );
  assert.equal((await mutate('patch', `/users/${me._id}`, { active: false })).status, 409);
});

test('roles share live permissions and zones across users; admin and cash details are protected', async () => {
  const definition = {
    name: 'Producción de tarde',
    permissions: ['production', 'suppliers'],
    zones: ['CUADRA', 'PASTELERIA'],
  };
  const role = await mutate('post', '/roles', definition);
  assert.equal(role.status, 201);
  assert.equal((await mutate('post', '/roles', definition)).status, 409);
  assert.equal((await mutate('patch', '/roles/ADMIN', definition)).status, 403);
  assert.equal(
    (await mutate('post', '/roles', { ...definition, name: 'Otro', permissions: ['finance'] }))
      .status,
    400,
  );
  const created = await mutate('post', '/users', {
    name: 'Acceso limitado',
    username: 'limited',
    password: '1234',
    role: role.body._id,
  });
  assert.equal(created.status, 201);
  const second = await mutate('post', '/users', {
    name: 'Segundo',
    username: 'limited-two',
    password: '1234',
    role: role.body._id,
  });
  assert.equal(second.status, 201);
  const secondAgent = request.agent(app);
  await secondAgent
    .post('/api/auth/login')
    .set('Origin', origin)
    .send({ identifier: 'limited-two', password: '1234' });
  const person = request.agent(app);
  const session = await person
    .post('/api/auth/login')
    .set('Origin', origin)
    .send({ identifier: 'limited', password: '1234' });
  assert.equal(session.status, 200);
  for (const path of [
    '/cash/current',
    '/menus',
    '/users',
    '/roles',
    '/finance/reports',
    '/orders',
    '/products',
  ])
    assert.equal((await person.get('/api' + path)).status, 403, path);
  assert.equal((await person.get('/api/production-orders?sector=COCINA')).status, 403);
  const summary = await person.get('/api/production-orders/summary');
  assert.equal(summary.status, 200);
  assert.deepEqual(
    summary.body.sectors.map((s) => s.sector),
    ['CUADRA', 'PASTELERIA'],
  );
  const post = (sector) =>
    person
      .post('/api/production-orders')
      .set('Origin', origin)
      .set('X-CSRF-Token', session.body.csrfToken)
      .send({ sector, customerName: 'Cliente', product: 'Pan', description: '', quantity: 1 });
  assert.equal((await post('COCINA')).status, 403);
  assert.equal((await post('CUADRA')).status, 201);
  assert.equal((await post('PASTELERIA')).status, 201);
  const rows = await person.get('/api/production-orders?sector=CUADRA');
  assert.equal(rows.body.length, 1);
  assert.equal(rows.body[0].sector, 'CUADRA');
  assert.equal(
    (
      await mutate('patch', '/roles/' + role.body._id, {
        name: 'Ventas de tarde',
        permissions: ['cash'],
        zones: [],
      })
    ).status,
    200,
  );
  assert.equal((await person.get('/api/production-orders')).status, 403);
  assert.equal((await secondAgent.get('/api/production-orders')).status, 403);
  assert.equal((await secondAgent.get('/api/cash/current')).status, 200);
  assert.equal((await secondAgent.get('/api/auth/me')).body.user.roleName, 'Ventas de tarde');
  const cash = await person.get('/api/cash/current');
  assert.equal(cash.status, 200);
  assert.equal(cash.body.summary, undefined);
  assert.equal((await person.get('/api/cash/history')).status, 403);
  assert.equal((await mutate('post', '/cash/open', { openingCents: 0 })).status, 201);
  const sale = await mutate('post', '/cash/sales', {
    idempotencyKey: 'ff7cbe69-1f7e-4994-96b1-12a66bbb7777',
    items: [{ productId: '000000000000000000000001', quantity: 1 }],
    manualAmountCents: 100,
    paymentMethod: 'CASH',
    description: 'Venta admin',
  });
  assert.equal(sale.status, 201);
  const shift = (await person.get('/api/cash/current')).body;
  assert.equal(shift.sales.length, 1);
  assert.equal(shift.sales[0].idempotencyKey, undefined);
  assert.equal(shift.sales[0].requestHash, undefined);
  const edit = await person
    .patch('/api/cash/sales/' + sale.body._id)
    .set('Origin', origin)
    .set('X-CSRF-Token', session.body.csrfToken)
    .send({
      revision: 0,
      description: '',
      paymentMethod: 'CASH',
      items: [{ productId: '000000000000000000000001', quantity: 1, priceCents: 100 }],
    });
  assert.equal(edit.status, 403);
  assert.equal((await admin.get('/api/cash/current')).body.summary.totalCents, 100);
  assert.equal((await mutate('post', '/cash/close', { countedCents: 100, note: '' })).status, 200);

  assert.equal(
    (await mutate('patch', '/users/' + created.body._id, { permissions: ['finance'] })).status,
    400,
  );
  assert.equal(
    (await mutate('patch', '/users/' + created.body._id, { role: 'ADMIN' })).status,
    400,
  );
  assert.equal(
    (
      await mutate('post', '/users', {
        name: 'Admin extra',
        username: 'extra',
        password: '1234',
        role: 'ADMIN',
      })
    ).status,
    400,
  );
  const me = (await admin.get('/api/auth/me')).body.user;
  assert.equal((await mutate('patch', '/users/' + me._id, { permissions: [] })).status, 400);
  assert.equal(
    (await mutate('patch', '/users/' + created.body._id, { role: 'missing-role' })).status,
    400,
  );
  assert.equal(
    (await mutate('patch', '/users/' + created.body._id, { role: 'CUADRA' })).status,
    200,
  );
  assert.equal((await person.get('/api/cash/current')).status, 403);
  assert.equal((await person.get('/api/production-orders')).status, 200);
  assert.equal((await mutate('patch', '/users/' + me._id, { role: 'COCINA' })).status, 409);
});

test('role ABM persists across app recreation and prevents dangling user assignments', async () => {
  const definition = { name: 'Rol temporal', permissions: ['production'], zones: ['CUADRA'] };
  const created = await mutate('post', '/roles', definition);
  assert.equal(created.status, 201);
  const key = created.body._id;
  assert.equal((await AccessRole.findById(key)).name, definition.name);
  const updated = { name: 'Rol actualizado', permissions: ['suppliers'], zones: ['COCINA'] };
  assert.equal((await mutate('patch', '/roles/' + key, updated)).status, 200);
  const stored = await AccessRole.findById(key).lean();
  assert.equal(stored.name, updated.name);
  assert.deepEqual(stored.permissions, updated.permissions);
  assert.deepEqual(stored.zones, updated.zones);
  const freshApp = createApp({
    secret: 'test-only-secret-which-is-longer-than-thirty-two-characters',
    origins: [origin],
    production: false,
    timezone: 'America/Argentina/Buenos_Aires',
  });
  const fresh = request.agent(freshApp);
  const signedIn = await fresh
    .post('/api/auth/login')
    .set('Origin', origin)
    .send({ identifier: 'administrator', password: '1234' });
  assert.equal(signedIn.status, 200);
  assert.equal((await fresh.get('/api/roles')).body.find((r) => r._id === key).name, updated.name);
  const user = await mutate('post', '/users', {
    name: 'Asignado',
    username: 'role-owner',
    password: '1234',
    role: key,
  });
  assert.equal(user.status, 201);
  assert.equal((await mutate('delete', '/roles/' + key, {})).status, 409);
  assert.equal((await mutate('patch', '/users/' + user.body._id, { active: false })).status, 200);
  assert.equal((await mutate('delete', '/roles/' + key, {})).status, 409);
  assert.equal(
    (await mutate('patch', '/users/' + user.body._id, { role: 'MOSTRADOR' })).status,
    200,
  );
  assert.equal((await mutate('delete', '/roles/' + key, {})).status, 200);
  assert.equal((await AccessRole.findById(key)).deleted, true);
  assert.equal(
    (await fresh.get('/api/roles')).body.some((r) => r._id === key),
    false,
  );
  assert.equal((await mutate('patch', '/roles/' + key, updated)).status, 404);
  assert.equal((await mutate('delete', '/roles/' + key, {})).status, 404);
  assert.equal((await mutate('patch', '/users/' + user.body._id, { role: key })).status, 400);
  assert.equal((await mutate('delete', '/roles/ADMIN', {})).status, 403);
  assert.equal((await mutate('delete', '/roles/missing-role', {})).status, 404);
  assert.equal((await mutate('post', '/roles', updated)).status, 201);
  // A deleted built-in role must not reappear through the legacy defaults.
  assert.equal((await mutate('delete', '/roles/SANDWICHERIA', {})).status, 200);
  assert.equal(
    (await fresh.get('/api/roles')).body.some((r) => r._id === 'SANDWICHERIA'),
    false,
  );
  assert.equal(
    (await mutate('patch', '/users/' + user.body._id, { role: 'SANDWICHERIA' })).status,
    400,
  );
  assert.equal((await AccessRole.findById('SANDWICHERIA')).deleted, true);
  const recreatedBuiltin = await mutate('post', '/roles', { ...definition, name: 'Sandwichería' });
  assert.equal(recreatedBuiltin.status, 201);
  assert.notEqual(recreatedBuiltin.body._id, 'SANDWICHERIA');
  assert.ok(await Audit.exists({ action: 'ROLE_DELETED', targetId: key }));
  const concurrent = await mutate('post', '/roles', { ...definition, name: 'Rol concurrente' });
  const raceKey = concurrent.body._id;
  const results = await Promise.all([
    mutate('delete', '/roles/' + raceKey, {}),
    mutate('patch', '/users/' + user.body._id, { role: raceKey }),
  ]);
  const owner = await User.findById(user.body._id);
  const raceRole = await AccessRole.findById(raceKey);
  assert.ok(!(owner.role === raceKey && raceRole.deleted));
  assert.deepEqual(results.map((r) => r.status).sort(), raceRole.deleted ? [200, 400] : [200, 409]);
  const unauthorized = request.agent(app);
  const session = await unauthorized
    .post('/api/auth/login')
    .set('Origin', origin)
    .send({ identifier: 'dos', password: '1234' });
  assert.equal(
    (
      await unauthorized
        .delete('/api/roles/' + raceKey)
        .set('Origin', origin)
        .set('X-CSRF-Token', session.body.csrfToken)
    ).status,
    403,
  );
});

test('only admin resets passwords, revokes sessions and records no secret in audit', async () => {
  const user = await User.findOne({ username: 'dos' });
  const counter = request.agent(app);
  const r = await counter
    .post('/api/auth/login')
    .set('Origin', origin)
    .send({ identifier: 'dos', password: '1234' });
  assert.equal(r.status, 200);
  const path = `/users/${user._id}/password`;
  assert.equal(
    (
      await counter
        .patch('/api' + path)
        .set('Origin', origin)
        .set('X-CSRF-Token', r.body.csrfToken)
        .send({ password: 'new-password' })
    ).status,
    403,
  );
  assert.equal(
    (
      await admin
        .patch('/api' + path)
        .set('Origin', origin)
        .send({ password: 'new-password' })
    ).status,
    403,
  );
  assert.equal((await mutate('patch', path, { password: '123' })).status, 400);
  assert.equal(
    (await mutate('patch', path, { password: 'new-password', role: 'ADMIN' })).status,
    400,
  );
  assert.equal(
    (
      await mutate('patch', '/users/000000000000000000000000/password', {
        password: 'new-password',
      })
    ).status,
    404,
  );
  const changed = await mutate('patch', path, { password: 'new-password' });
  assert.equal(changed.status, 200);
  assert.deepEqual(changed.body, { ok: true });
  assert.equal((await counter.get('/api/auth/me')).status, 401);
  assert.equal((await login({ identifier: 'dos', password: '1234' })).status, 401);
  assert.equal((await login({ identifier: 'dos', password: 'new-password' })).status, 200);
  assert.equal((await admin.get('/api/auth/me')).status, 200);
  const audit = (await admin.get('/api/audit')).body.find(
    (a) => a.action === 'USER_PASSWORD_CHANGED',
  );
  assert.equal(audit.targetId, String(user._id));
  assert.deepEqual(audit.details || {}, {});
  assert.equal(JSON.stringify(audit).includes('new-password'), false);
  const stored = await User.findById(user._id).select('+passwordHash');
  assert.notEqual(stored.passwordHash, 'new-password');
  assert.equal(stored.sessionVersion, 1);
  const me = (await admin.get('/api/auth/me')).body.user;
  assert.equal(
    (await mutate('patch', `/users/${me._id}/password`, { password: 'admin-new-password' })).status,
    200,
  );
  assert.equal((await admin.get('/api/auth/me')).status, 401);
});
