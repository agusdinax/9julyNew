import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { createApp } from '../src/app.js';
import { seed } from '../src/seed.js';
import { WeeklyMenu, Audit } from '../src/models.js';
import { emptyMenu, weekOf } from '../src/modules/menus.js';
import { localMongoBinary } from '../../scripts/mongo-options.mjs';
const origin = 'http://localhost:5174';
let mongo, app;
const users = {};
const mutate = (role, method, path, body) =>
  users[role].agent[method](`/api${path}`)
    .set('Origin', origin)
    .set('X-CSRF-Token', users[role].token)
    .send(body);
const week = weekOf(
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Argentina/Buenos_Aires',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date()),
);
const payload = (w = week) => {
  const { weekStart, ...body } = emptyMenu(w);
  body.days[0].sandwiches = 'Baguette de milanesa con lechuga y tomate';
  body.vegetarian = 'Medallones de quinoa con ensalada';
  return body;
};
before(
  async () => {
    mongo = await MongoMemoryReplSet.create({
      replSet: { count: 1, storageEngine: 'wiredTiger' },
      binary: localMongoBinary,
    });
    await mongoose.connect(mongo.getUri());
    await seed({ email: 'admin@menu.test', password: 'Test-password-123456' });
    app = createApp({
      secret: 'test-only-secret-which-is-longer-than-thirty-two-characters',
      origins: [origin],
      production: false,
      timezone: 'America/Argentina/Buenos_Aires',
    });
    for (const role of ['ADMIN', 'MOSTRADOR', 'COCINA', 'CUADRA', 'PASTELERIA', 'SANDWICHERIA']) {
      if (role !== 'ADMIN')
        assert.equal(
          (
            await mutate('ADMIN', 'post', '/users', {
              name: role,
              email: `${role.toLowerCase()}@menu.test`,
              password: 'Test-password-123456',
              role,
            })
          ).status,
          201,
        );
      const agent = request.agent(app);
      const login = await agent
        .post('/api/auth/login')
        .set('Origin', origin)
        .send({ email: `${role.toLowerCase()}@menu.test`, password: 'Test-password-123456' });
      assert.equal(login.status, 200);
      users[role] = { agent, token: login.body.csrfToken };
    }
  },
  { timeout: 240000 },
);
after(async () => {
  await mongoose.disconnect();
  if (mongo) await mongo.stop();
});

test('menu permissions, CSRF, persistence, publication and stale edits', async () => {
  assert.equal((await request(app).get(`/api/menus/${week}`)).status, 401);
  assert.equal((await request(app).get(`/api/menus/${week}/pdf`)).status, 401);
  for (const role of ['CUADRA', 'PASTELERIA', 'SANDWICHERIA']) {
    for (const path of [`/api/menus/${week}`, `/api/menus/${week}/pdf`])
      assert.equal((await users[role].agent.get(path)).status, 403);
    assert.equal((await mutate(role, 'put', `/menus/${week}`, payload())).status, 403);
  }
  assert.equal(
    (await users.ADMIN.agent.put(`/api/menus/${week}`).set('Origin', origin).send(payload()))
      .status,
    403,
  );
  assert.equal((await users.ADMIN.agent.get(`/api/menus/${week}/pdf`)).status, 404);
  let revision = 0;
  for (const role of ['ADMIN', 'MOSTRADOR', 'COCINA']) {
    assert.equal((await users[role].agent.get(`/api/menus/${week}`)).status, 200);
    const saved = await mutate(role, 'put', `/menus/${week}`, { ...payload(), revision });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    revision++;
    assert.equal(saved.body.revision, revision);
  }
  assert.equal((await request(app).get('/api/public/menu')).body.menu, null);
  assert.equal(
    (await mutate('COCINA', 'put', `/menus/${week}`, { ...payload(), revision: 1 })).status,
    409,
  );
  let r = await mutate('MOSTRADOR', 'put', `/menus/${week}`, {
    ...payload(),
    revision,
    published: true,
  });
  assert.equal(r.status, 200);
  revision++;
  r = await request(app).get('/api/public/menu');
  assert.equal(r.body.menu.days[0].sandwiches, payload().days[0].sandwiches);
  assert.equal('updatedBy' in r.body.menu, false);
  const pdf = await users.COCINA.agent.get(`/api/menus/${week}/pdf`);
  assert.equal(pdf.status, 200);
  assert.match(pdf.headers['content-type'], /application\/pdf/);
  assert.match(pdf.headers['content-disposition'], /attachment/);
  assert.equal(pdf.body.subarray(0, 5).toString(), '%PDF-');
  const future = '2030-11-04';
  assert.equal(
    (await mutate('ADMIN', 'put', `/menus/${future}`, { ...payload(future), published: true }))
      .status,
    200,
  );
  assert.equal((await request(app).get('/api/public/menu')).body.menu.weekStart, week);
  assert.equal(
    (await mutate('COCINA', 'put', `/menus/${week}`, { ...payload(), revision, published: false }))
      .status,
    200,
  );
  assert.equal((await request(app).get('/api/public/menu')).body.menu, null);
  assert.equal(await Audit.countDocuments({ action: 'WEEKLY_MENU_UPDATED' }), 6);
  assert.equal((await WeeklyMenu.findOne({ weekStart: week })).revision, revision + 1);
});

test('menu validates dates, day order, limits and empty publication', async () => {
  for (const date of ['2026-02-30', '2026-11-03', 'garbage'])
    assert.equal((await users.ADMIN.agent.get(`/api/menus/${date}`)).status, 400);
  const body = payload('2031-01-06');
  for (const invalid of [
    { ...body, days: body.days.slice(1) },
    { ...body, days: [...body.days].reverse() },
    { ...body, vegetarian: 'x'.repeat(601) },
    { ...body, revision: -1 },
    { ...body, days: body.days.map((d) => ({ ...d, closedLabel: '' })) },
    {
      ...body,
      published: true,
      vegetarian: '',
      days: body.days.map((d) => ({ ...d, sandwiches: '' })),
    },
  ])
    assert.equal((await mutate('ADMIN', 'put', '/menus/2031-01-06', invalid)).status, 400);
  const concurrent = await Promise.all(
    [1, 2].map(() => mutate('ADMIN', 'put', '/menus/2031-01-06', body)),
  );
  assert.deepEqual(concurrent.map((r) => r.status).sort(), [200, 409]);
});

test('deleting a saved menu checks permissions and revision and clears its history entry', async () => {
  const old = '2020-01-06';
  const path = `/menus/${old}`;
  await mutate('ADMIN', 'put', path, payload(old));
  assert.equal((await mutate('CUADRA', 'delete', path, { revision: 1 })).status, 403);
  assert.equal((await mutate('COCINA', 'delete', path, { revision: 2 })).status, 409);
  const deleted = await mutate('COCINA', 'delete', path, { revision: 1 });
  assert.equal(deleted.status, 200);
  assert.deepEqual(deleted.body, emptyMenu(old));
  assert.equal(await WeeklyMenu.countDocuments({ weekStart: old }), 0);
  assert.equal((await users.ADMIN.agent.get(`/api${path}/pdf`)).status, 404);
  assert.equal(await Audit.countDocuments({ action: 'WEEKLY_MENU_DELETED' }), 1);
});

test('saved weeks are listed for menu roles, paginated, and remain independent', async () => {
  assert.equal((await request(app).get('/api/menus')).status, 401);
  for (const role of ['CUADRA', 'PASTELERIA', 'SANDWICHERIA'])
    assert.equal((await users[role].agent.get('/api/menus')).status, 403);
  for (let i = 0; i < 13; i++) {
    const d = new Date('2032-01-05T12:00:00Z');
    d.setUTCDate(d.getUTCDate() + i * 7);
    const w = d.toISOString().slice(0, 10);
    assert.equal(
      (await mutate('COCINA', 'put', `/menus/${w}`, { ...payload(w), published: i % 2 === 0 }))
        .status,
      200,
    );
  }
  for (const role of ['ADMIN', 'MOSTRADOR', 'COCINA']) {
    const first = await users[role].agent.get('/api/menus?page=1');
    const second = await users[role].agent.get('/api/menus?page=2');
    assert.equal(first.status, 200);
    assert.equal(first.body.rows.length, 12);
    assert.equal(first.body.total, await WeeklyMenu.countDocuments());
    assert.ok(second.body.rows.length > 0);
    assert.ok(
      !first.body.rows.some((a) => second.body.rows.some((b) => a.weekStart === b.weekStart)),
    );
    assert.deepEqual(
      first.body.rows.map((r) => r.weekStart),
      first.body.rows
        .map((r) => r.weekStart)
        .sort()
        .reverse(),
    );
  }
  assert.equal((await users.ADMIN.agent.get('/api/menus?page=0')).status, 400);
  const old = (await users.COCINA.agent.get(`/api/menus/${week}`)).body;
  assert.equal(old.days[0].sandwiches, payload().days[0].sandwiches);
  assert.equal((await request(app).get('/api/public/menu')).body.menu, null);
  assert.equal((await users.ADMIN.agent.get('/api/menus/2032-01-05')).body.published, true);
});
