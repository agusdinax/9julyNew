import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { createApp } from '../src/app.js';
import { seed } from '../src/seed.js';
import {
  User,
  Sale,
  CashSession,
  Audit,
  Expense,
  Order,
  Product,
  Settings,
} from '../src/models.js';
import { summarize, totalOf } from '../src/lib.js';
import { pendingTodayFilter } from '../src/permissions.js';
import { localMongoBinary } from '../../scripts/mongo-options.mjs';
let mongo, app, admin, cashier, csrf, cashierCsrf, products;

test('expense categories support admin edits, visibility and custom expenses without losing history', async () => {
  const initial = await admin.get('/api/expense-categories');
  assert.equal(initial.status, 200);
  assert.equal(initial.body.length, 8);
  assert.equal((await request(app).get('/api/expense-categories')).status, 401);
  assert.equal(
    (await mutation(cashier, 'post', '/expense-categories', { label: 'Insumos' }, cashierCsrf))
      .status,
    403,
  );
  const added = await mutation(admin, 'post', '/expense-categories', {
    label: 'Insumos especiales',
  });
  assert.equal(added.status, 201);
  const code = added.body.at(-1).code;
  assert.match(code, /^EXP_/);
  assert.equal(
    (await mutation(admin, 'post', '/expense-categories', { label: 'insumos especiales' })).status,
    409,
  );
  assert.equal(
    (await mutation(admin, 'patch', `/expense-categories/${code}`, { label: 'Insumos de cocina' }))
      .status,
    200,
  );
  assert.equal((await mutation(admin, 'patch', `/expense-categories/${code}`, {})).status, 400);
  const expense = {
    idempotencyKey: randomUUID(),
    businessDate: '2026-11-08',
    amountCents: 15000,
    description: 'Compra de insumos',
    category: code,
    paymentMethod: 'CASH',
  };
  const created = await mutation(admin, 'post', '/finance/expenses', expense);
  assert.equal(created.status, 201);
  assert.equal(
    (await mutation(admin, 'patch', `/expense-categories/${code}`, { active: false })).status,
    200,
  );
  assert.equal(
    (
      await mutation(admin, 'post', '/finance/expenses', {
        ...expense,
        idempotencyKey: randomUUID(),
      })
    ).status,
    409,
  );
  assert.equal(
    (await mutation(admin, 'post', '/finance/expenses', expense)).body._id,
    created.body._id,
  );
  assert.equal((await Expense.findById(created.body._id)).category, code);
  const hidden = (await cashier.get('/api/expense-categories')).body.find((c) => c.code === code);
  assert.equal(hidden.active, false);
  assert.equal(hidden.label, 'Insumos de cocina');
  // Leave only one visible category, then verify the invariant and restore defaults.
  for (const c of initial.body.slice(1)) {
    assert.equal(
      (await mutation(admin, 'patch', `/expense-categories/${c.code}`, { active: false })).status,
      200,
    );
  }
  assert.equal(
    (
      await mutation(admin, 'patch', `/expense-categories/${initial.body[0].code}`, {
        active: false,
      })
    ).status,
    400,
  );
  for (const c of initial.body.slice(1))
    await mutation(admin, 'patch', `/expense-categories/${c.code}`, { active: true });
  assert.equal(
    (await mutation(admin, 'patch', `/expense-categories/${code}`, { active: true })).status,
    200,
  );
  assert.equal(
    (
      await mutation(admin, 'post', '/finance/expenses', {
        ...expense,
        idempotencyKey: randomUUID(),
      })
    ).status,
    201,
  );
  await Expense.deleteMany({ category: code });
});
const origin = 'http://localhost:5174';
const config = {
  secret: 'test-only-secret-which-is-longer-than-thirty-two-characters',
  origins: [origin, 'http://localhost:5173'],
  production: false,
  timezone: 'America/Argentina/Buenos_Aires',
};
const mutation = (agent, method, path, body, token = csrf) =>
  agent[method](`/api${path}`).set('Origin', origin).set('X-CSRF-Token', token).send(body);
before(
  async () => {
    mongo = await MongoMemoryReplSet.create({
      replSet: { count: 1, storageEngine: 'wiredTiger' },
      binary: localMongoBinary,
    });
    await mongoose.connect(mongo.getUri());
    await seed({ email: 'admin@test.com', password: 'Test-password-123456' });
    app = createApp(config);
    admin = request.agent(app);
    cashier = request.agent(app);
    let r = await mutation(
      admin,
      'post',
      '/auth/login',
      { email: 'admin@test.com', password: 'Test-password-123456' },
      '',
    );
    assert.equal(r.status, 200);
    csrf = r.body.csrfToken;
    r = await mutation(admin, 'post', '/users', {
      name: 'Cajera',
      email: 'cash@test.com',
      password: 'Test-password-123456',
      role: 'MOSTRADOR',
    });
    assert.equal(r.status, 201);
    r = await mutation(
      cashier,
      'post',
      '/auth/login',
      { email: 'cash@test.com', password: 'Test-password-123456' },
      '',
    );
    assert.equal(r.status, 200);
    cashierCsrf = r.body.csrfToken;
    products = (await admin.get('/api/products')).body;
  },
  { timeout: 240000 },
);
after(async () => {
  await mongoose.disconnect();
  if (mongo) await mongo.stop();
});
test('public catalog exposes no credentials; private data requires authentication', async () => {
  const r = await request(app).get('/api/public/catalog');
  assert.equal(r.status, 200);
  assert.equal(r.body.products.length, 6);
  assert.equal(JSON.stringify(r.body).includes('password'), false);
  assert.equal((await request(app).get('/api/cash/current')).status, 401);
  assert.equal((await request(app).get('/api/users')).status, 401);
});
test('CSRF, origin, roles and malformed IDs are enforced on server', async () => {
  assert.equal(
    (await admin.post('/api/cash/open').set('Origin', origin).send({ openingCents: 0 })).status,
    403,
  );
  assert.equal(
    (
      await admin
        .post('/api/cash/open')
        .set('Origin', 'https://evil.example')
        .set('X-CSRF-Token', csrf)
        .send({ openingCents: 0 })
    ).status,
    403,
  );
  assert.equal((await mutation(cashier, 'put', '/settings', {}, cashierCsrf)).status, 403);
  assert.equal(
    (await mutation(admin, 'patch', '/orders/not-an-id/status', { status: 'READY' })).status,
    400,
  );
});
test('orders are priced by server; malformed/negative/inactive requests fail', async () => {
  const item = { productId: products[0]._id, quantity: 1 };
  const input = { customerName: 'Cliente', phone: '1123456789', note: '', items: [item] };
  assert.equal(
    (await mutation(admin, 'post', '/public/orders', { ...input, totalCents: 1 })).status,
    400,
  );
  assert.equal(
    (
      await mutation(admin, 'post', '/public/orders', {
        ...input,
        items: [{ ...item, quantity: -1 }],
      })
    ).status,
    400,
  );
  const r = await mutation(admin, 'post', '/public/orders', input);
  assert.equal(r.status, 201);
  assert.equal(r.body.totalCents, products[0].priceCents);
  assert.equal(await Sale.countDocuments(), 0);
});
test('one open register; cannot sell before opening', async () => {
  const sale = {
    idempotencyKey: randomUUID(),
    items: [{ productId: products[0]._id, quantity: 1 }],
    paymentMethod: 'CASH',
  };
  assert.equal((await mutation(admin, 'post', '/cash/sales', sale)).status, 409);
  const opening = await Promise.all([
    mutation(cashier, 'post', '/cash/open', { openingCents: 100000 }, cashierCsrf),
    mutation(cashier, 'post', '/cash/open', { openingCents: 100000 }, cashierCsrf),
  ]);
  assert.equal(opening.filter((r) => r.status === 201).length, 1);
  assert.equal(opening.filter((r) => r.status === 409).length, 1);
  assert.equal(await CashSession.countDocuments({ status: 'OPEN' }), 1);
});
test('sales use historical prices, idempotency, integer quantities and split payment totals', async () => {
  const p = products.find((p) => p.unit === 'unidad');
  const input = {
    idempotencyKey: randomUUID(),
    items: [{ productId: p._id, quantity: 2 }],
    paymentMethod: 'CASH',
  };
  const first = await mutation(cashier, 'post', '/cash/sales', input, cashierCsrf);
  assert.equal(first.status, 201);
  const retry = await mutation(cashier, 'post', '/cash/sales', input, cashierCsrf);
  assert.equal(retry.status, 201);
  assert.equal(retry.body._id, first.body._id);
  assert.equal(
    (
      await mutation(
        cashier,
        'post',
        '/cash/sales',
        { ...input, paymentMethod: 'CARD' },
        cashierCsrf,
      )
    ).status,
    409,
  );
  assert.equal(
    (
      await mutation(
        cashier,
        'post',
        '/cash/sales',
        { ...input, idempotencyKey: randomUUID(), items: [{ productId: p._id, quantity: 0.5 }] },
        cashierCsrf,
      )
    ).status,
    400,
  );
  for (const paymentMethod of ['CARD', 'TRANSFER'])
    assert.equal(
      (
        await mutation(
          cashier,
          'post',
          '/cash/sales',
          { ...input, idempotencyKey: randomUUID(), paymentMethod },
          cashierCsrf,
        )
      ).status,
      201,
    );
  const snapshot = await admin.get('/api/cash/current');
  assert.equal(snapshot.body.summary.expectedCents, 100000 + p.priceCents * 2);
  assert.equal(snapshot.body.summary.totalCents, p.priceCents * 6);
  const { _id, createdAt, updatedAt, ...fields } = p;
  assert.equal(
    (
      await mutation(admin, 'put', `/products/${p._id}`, {
        ...fields,
        priceCents: p.priceCents + 100,
      })
    ).status,
    200,
  );
  assert.equal((await Sale.findById(first.body._id)).items[0].priceCents, p.priceCents);
});
test('web orders collect once, preserve quote, require payment before delivery', async () => {
  const r = await mutation(admin, 'post', '/public/orders', {
    customerName: 'Ana',
    phone: '1123456789',
    note: '',
    items: [{ productId: products[0]._id, quantity: 1 }],
  });
  assert.equal(r.status, 201);
  const orderId = r.body._id;
  assert.equal(
    (await mutation(admin, 'patch', `/orders/${orderId}/status`, { status: 'COMPLETED' })).status,
    409,
  );
  for (const status of ['CONFIRMED', 'READY'])
    assert.equal(
      (await mutation(admin, 'patch', `/orders/${orderId}/status`, { status })).status,
      200,
    );
  assert.equal(
    (await mutation(admin, 'patch', `/orders/${orderId}/status`, { status: 'COMPLETED' })).status,
    409,
  );
  const input = {
    idempotencyKey: randomUUID(),
    items: [{ productId: products[0]._id, quantity: 1 }],
    paymentMethod: 'CARD',
    orderId,
  };
  assert.equal((await mutation(admin, 'post', '/cash/sales', input)).status, 201);
  assert.equal(
    (await mutation(admin, 'post', '/cash/sales', { ...input, idempotencyKey: randomUUID() }))
      .status,
    409,
  );
  assert.equal(
    (await mutation(admin, 'patch', `/orders/${orderId}/status`, { status: 'CANCELLED' })).status,
    409,
  );
  assert.equal(
    (await mutation(admin, 'patch', `/orders/${orderId}/status`, { status: 'COMPLETED' })).status,
    200,
  );
});
test('closing is final; concurrent sale vs close cannot lose money', async () => {
  const sale = {
    idempotencyKey: randomUUID(),
    items: [{ productId: products[0]._id, quantity: 1 }],
    paymentMethod: 'CASH',
  };
  const [a, b] = await Promise.all([
    mutation(cashier, 'post', '/cash/sales', sale, cashierCsrf),
    mutation(
      cashier,
      'post',
      '/cash/close',
      { countedCents: 123456, note: 'Arqueo de prueba' },
      cashierCsrf,
    ),
  ]);
  assert.ok([201, 409].includes(a.status));
  assert.equal(b.status, 200);
  const closed = await CashSession.findById(b.body._id);
  const sales = await Sale.find({ cashSessionId: closed._id });
  const expected = summarize(closed.openingCents, sales).expectedCents;
  assert.equal(closed.expectedCents, expected);
  assert.equal(closed.salesTotalCents, summarize(closed.openingCents, sales).totalCents);
  assert.equal(closed.salesCount, sales.length);
  assert.equal(b.body.closingReceipt.salesCount, sales.length);
  assert.equal(b.body.closingReceipt.salesTotalCents, closed.salesTotalCents);
  assert.equal(closed.closingReceipt.expectedCents, expected);
  assert.equal(closed.differenceCents, 123456 - expected);
  assert.equal(
    (
      await mutation(
        cashier,
        'post',
        '/cash/sales',
        { ...sale, idempotencyKey: randomUUID() },
        cashierCsrf,
      )
    ).status,
    409,
  );
  assert.equal(
    (await mutation(cashier, 'post', '/cash/close', { countedCents: 0, note: '' }, cashierCsrf))
      .status,
    409,
  );
  assert.ok((await Audit.countDocuments({ action: 'CASH_CLOSED' })) === 1);
});
test('deactivated user loses access even with previously issued JWT', async () => {
  const user = await User.findOne({ email: 'cash@test.com' });
  assert.equal(
    (await mutation(admin, 'patch', `/users/${user._id}`, { active: false })).status,
    200,
  );
  assert.equal((await cashier.get('/api/cash/current')).status, 401);
});
test('another counter user can sell and close the shared register; inactive products cannot be ordered', async () => {
  await mutation(admin, 'post', '/users', {
    name: 'Segundo cajero',
    email: 'second@test.com',
    password: 'Test-password-123456',
    role: 'MOSTRADOR',
  });
  const second = request.agent(app);
  const login = await mutation(
    second,
    'post',
    '/auth/login',
    { email: 'second@test.com', password: 'Test-password-123456' },
    '',
  );
  assert.equal(login.status, 200);
  const token = login.body.csrfToken;
  assert.equal((await mutation(admin, 'post', '/cash/open', { openingCents: 0 })).status, 201);
  assert.equal(
    (
      await mutation(
        second,
        'post',
        '/cash/sales',
        {
          idempotencyKey: randomUUID(),
          items: [{ productId: products[0]._id, quantity: 1 }],
          paymentMethod: 'CASH',
        },
        token,
      )
    ).status,
    201,
  );
  const p = products[0];
  const { _id, createdAt, updatedAt, ...fields } = p;
  assert.equal(
    (await mutation(admin, 'put', `/products/${_id}`, { ...fields, active: false })).status,
    200,
  );
  assert.equal(
    (
      await mutation(admin, 'post', '/public/orders', {
        customerName: 'Prueba',
        phone: '1100000000',
        note: '',
        items: [{ productId: _id, quantity: 1 }],
      })
    ).status,
    409,
  );
  assert.equal(
    (await request(app).get('/api/public/catalog')).body.products.some((p) => p._id === _id),
    false,
  );
  assert.equal(
    (await mutation(second, 'post', '/cash/close', { countedCents: 0, note: '' }, token)).status,
    200,
  );
});
test('money limits and cash summary are deterministic', () => {
  assert.throws(() => totalOf([{ totalCents: 100000001 }]));
  assert.deepEqual(
    summarize(100, [
      { paymentMethod: 'CASH', totalCents: 250 },
      { paymentMethod: 'CARD', totalCents: 500 },
    ]),
    {
      CASH: 250,
      CARD: 500,
      TRANSFER: 0,
      totalCents: 750,
      expectedCents: 350,
      count: 2,
      expensesByMethod: { CASH: 0, CARD: 0, TRANSFER: 0 },
      expenseTotalCents: 0,
    },
  );
});
test('shared expenses are idempotent, private, classified and reconciled at closure', async () => {
  const counter = request.agent(app);
  const login = await mutation(
    counter,
    'post',
    '/auth/login',
    { email: 'second@test.com', password: 'Test-password-123456' },
    '',
  );
  const token = login.body.csrfToken;
  assert.equal(login.body.user.role, 'MOSTRADOR');
  const input = {
    idempotencyKey: randomUUID(),
    amountCents: 10000,
    description: 'Harina del proveedor',
    category: 'SUPPLIER',
    paymentMethod: 'CASH',
  };
  assert.equal((await mutation(counter, 'post', '/cash/expenses', input, token)).status, 409);
  const opening = await mutation(admin, 'post', '/cash/open', { openingCents: 50000 });
  assert.equal(opening.status, 201);
  for (const amountCents of [0, -1, 1.5])
    assert.equal(
      (await mutation(counter, 'post', '/cash/expenses', { ...input, amountCents }, token)).status,
      400,
    );
  const result = await mutation(counter, 'post', '/cash/expenses', input, token);
  assert.equal(result.status, 201);
  const retry = await mutation(counter, 'post', '/cash/expenses', input, token);
  assert.equal(retry.body._id, result.body._id);
  assert.equal(
    (await mutation(counter, 'post', '/cash/expenses', { ...input, amountCents: 1 }, token)).status,
    409,
  );
  assert.equal(
    (
      await mutation(
        counter,
        'post',
        '/cash/expenses',
        {
          ...input,
          idempotencyKey: randomUUID(),
          category: 'DAILY',
          paymentMethod: 'CARD',
          amountCents: 2000,
        },
        token,
      )
    ).status,
    201,
  );
  assert.equal(
    (
      await mutation(
        counter,
        'post',
        '/cash/expenses',
        {
          ...input,
          idempotencyKey: randomUUID(),
          category: 'OTHER',
          paymentMethod: 'TRANSFER',
          amountCents: 3000,
        },
        token,
      )
    ).status,
    201,
  );
  const sale = await mutation(admin, 'post', '/cash/sales', {
    idempotencyKey: randomUUID(),
    paymentMethod: 'CARD',
    items: [{ productId: '000000000000000000000001', quantity: 1 }],
    manualAmountCents: 1500,
    description: 'Venta de mostrador',
  });
  assert.equal(sale.status, 201);
  const current = (await counter.get('/api/cash/current')).body;
  assert.deepEqual(Object.keys(current), ['session', 'sales', 'expenses']);
  assert.equal(current.sales.length, 1);
  assert.equal(current.expenses.length, 3);
  assert.equal(current.session.openingCents, undefined);
  assert.equal((await counter.get('/api/cash/history')).status, 403);
  assert.equal((await counter.get('/api/cash/expenses')).status, 403);
  assert.equal((await counter.get('/api/audit')).status, 403);
  const adminCurrent = (await admin.get('/api/cash/current')).body;
  assert.equal(adminCurrent.summary.expectedCents, 40000);
  assert.equal(adminCurrent.summary.expenseTotalCents, 15000);
  assert.equal(adminCurrent.expenses.length, 3);
  assert.equal(
    adminCurrent.expenses.find((e) => e._id === result.body._id).createdBy.name,
    'Segundo cajero',
  );
  const close = await mutation(
    counter,
    'post',
    '/cash/close',
    { countedCents: 39000, note: 'Conteo sin totales' },
    token,
  );
  assert.equal(close.status, 200);
  assert.equal(close.body.closingReceipt.countedCents, 39000);
  for (const field of [
    'openingCents',
    'countedCents',
    'expectedCents',
    'differenceCents',
    'salesTotalCents',
    'expenseTotalCents',
  ])
    assert.equal(close.body[field], undefined);
  const stored = await CashSession.findById(opening.body._id);
  assert.equal(stored.expectedCents, 40000);
  assert.equal(stored.differenceCents, -1000);
  assert.equal(stored.expenseTotalCents, 15000);
  assert.equal(stored.cashExpenseCents, 10000);
  assert.equal(await Expense.countDocuments({ cashSessionId: stored._id }), 3);
  const detailUrl = '/api/cash/history/' + stored._id;
  assert.equal((await counter.get(detailUrl)).status, 403);
  const detail = await admin.get(detailUrl);
  assert.equal(detail.status, 200);
  assert.equal(detail.body.expenses.length, 3);
  assert.ok(detail.body.expenses.some((expense) => expense._id === result.body._id));
  assert.deepEqual(
    detail.body.sales.map((row) => row._id),
    [sale.body._id],
  );
  assert.equal(detail.body.sales[0].totalCents, stored.salesTotalCents);
  assert.equal((await admin.get('/api/cash/expenses?sessionId=' + stored._id)).body.length, 3);
  assert.equal(
    (
      await mutation(
        counter,
        'post',
        '/cash/expenses',
        { ...input, idempotencyKey: randomUUID() },
        token,
      )
    ).status,
    409,
  );
});
test('counter only sees and changes pending orders from the Argentine business day', async () => {
  const counter = request.agent(app);
  const login = await mutation(
    counter,
    'post',
    '/auth/login',
    { email: 'second@test.com', password: 'Test-password-123456' },
    '',
  );
  const token = login.body.csrfToken;
  const today = pendingTodayFilter(config.timezone).$expr.$eq[1];
  const start = new Date(today + 'T03:00:00Z');
  const inserted = await Order.create([
    { customerName: 'Hoy pendiente', status: 'PENDING', createdAt: start },
    { customerName: 'Hoy listo', status: 'READY', createdAt: start },
    { customerName: 'Hoy entregado', status: 'COMPLETED', createdAt: start },
    { customerName: 'Ayer pendiente', status: 'PENDING', createdAt: new Date(start.getTime() - 1) },
  ]);
  const list = (await counter.get('/api/orders')).body;
  assert.ok(list.some((o) => o._id === String(inserted[0]._id)));
  assert.ok(list.some((o) => o._id === String(inserted[1]._id)));
  assert.ok(
    !list.some((o) => o._id === String(inserted[2]._id) || o._id === String(inserted[3]._id)),
  );
  assert.equal(
    (
      await mutation(
        counter,
        'patch',
        `/orders/${inserted[3]._id}/status`,
        { status: 'CONFIRMED' },
        token,
      )
    ).status,
    404,
  );
  assert.equal(
    (
      await mutation(
        counter,
        'patch',
        `/orders/${inserted[0]._id}/status`,
        { status: 'CONFIRMED' },
        token,
      )
    ).status,
    200,
  );
  assert.equal((await counter.get('/api/inquiries')).status, 403);
  assert.ok((await admin.get('/api/orders')).body.some((o) => o._id === String(inserted[3]._id)));
  assert.ok(
    !(await admin.get('/api/orders?pendingToday=1')).body.some(
      (o) => o._id === String(inserted[3]._id),
    ),
  );
});
test('expense vs close is serialized and cannot lose a committed expense', async () => {
  const opening = await mutation(admin, 'post', '/cash/open', { openingCents: 10000 });
  const [expense, close] = await Promise.all([
    mutation(admin, 'post', '/cash/expenses', {
      idempotencyKey: randomUUID(),
      amountCents: 1000,
      description: 'Gasto concurrente',
      category: 'DAILY',
      paymentMethod: 'CASH',
    }),
    mutation(admin, 'post', '/cash/close', { countedCents: 9000, note: '' }),
  ]);
  assert.ok([201, 409].includes(expense.status));
  assert.equal(close.status, 200);
  const expenses = await Expense.find({ cashSessionId: opening.body._id });
  const saved = await CashSession.findById(opening.body._id);
  assert.equal(saved.expectedCents, 10000 - expenses.reduce((n, e) => n + e.amountCents, 0));
});

test('admin-only sale details and edits preserve catalog and reject stale or closed changes', async () => {
  const counter = request.agent(app);
  const login = await mutation(
    counter,
    'post',
    '/auth/login',
    { email: 'second@test.com', password: 'Test-password-123456' },
    '',
  );
  const token = login.body.csrfToken;
  const p = await Product.findOne({ unit: 'kg', active: true });
  const originalPrice = p.priceCents;
  await mutation(admin, 'post', '/cash/open', { openingCents: 10000 });
  const created = await mutation(
    counter,
    'post',
    '/cash/sales',
    {
      idempotencyKey: randomUUID(),
      items: [{ productId: String(p._id), quantity: 1.25 }],
      paymentMethod: 'CASH',
      description: 'Compra original',
    },
    token,
  );
  assert.equal(created.status, 201);
  const path = `/cash/sales/${created.body._id}`;
  const input = {
    revision: 0,
    items: [{ productId: String(p._id), quantity: 1.25, priceCents: 40000 }],
    paymentMethod: 'CARD',
    description: 'Corregido en mostrador',
  };
  assert.equal((await mutation(counter, 'patch', path, input, token)).status, 403);
  const updated = await mutation(admin, 'patch', path, input);
  assert.equal(updated.status, 200);
  assert.equal(updated.body.totalCents, 50000);
  assert.equal(updated.body.revision, 1);
  assert.equal(updated.body.updatedBy, (await admin.get('/api/auth/me')).body.user._id);
  assert.equal((await Product.findById(p._id)).priceCents, originalPrice);
  const current = (await counter.get('/api/cash/current')).body;
  assert.equal(current.summary, undefined);
  assert.equal(current.sales[0].description, input.description);
  assert.equal((await admin.get('/api/cash/current')).body.sales[0].description, input.description);
  assert.equal((await admin.get('/api/cash/current')).body.summary.expectedCents, 10000);
  const audit = await Audit.findOne({ action: 'SALE_UPDATED', targetId: created.body._id });
  assert.equal(audit.details.before.description, 'Compra original');
  assert.equal(audit.details.after.totalCents, 50000);
  assert.equal((await mutation(admin, 'patch', path, input)).status, 409);
  assert.equal(
    (
      await mutation(admin, 'patch', path, {
        ...input,
        revision: 1,
        items: [{ ...input.items[0], priceCents: -1 }],
      })
    ).status,
    400,
  );
  const competing = await Promise.all([
    mutation(admin, 'patch', path, { ...input, revision: 1, paymentMethod: 'CASH' }),
    mutation(admin, 'patch', path, { ...input, revision: 1, paymentMethod: 'TRANSFER' }),
  ]);
  assert.deepEqual(competing.map((r) => r.status).sort(), [200, 409]);
  const finalSale = await Sale.findById(created.body._id);
  const expected = 10000 + (finalSale.paymentMethod === 'CASH' ? 50000 : 0);
  const close = await mutation(admin, 'post', '/cash/close', { countedCents: expected, note: '' });
  assert.equal(close.body.expectedCents, expected);
  assert.equal((await mutation(admin, 'patch', path, { ...input, revision: 2 })).status, 409);
});

test('admin edits synchronize a paid order and serialize with cash closing', async () => {
  const p = await Product.findOne({ unit: 'kg', active: true });
  const items = [{ productId: String(p._id), quantity: 0.5 }];
  const order = await mutation(admin, 'post', '/public/orders', {
    customerName: 'Prueba edición',
    phone: '1123456789',
    note: '',
    items,
  });
  assert.equal(order.status, 201);
  const opening = await mutation(admin, 'post', '/cash/open', { openingCents: 0 });
  const sale = await mutation(admin, 'post', '/cash/sales', {
    idempotencyKey: randomUUID(),
    items,
    orderId: order.body._id,
    paymentMethod: 'CASH',
  });
  assert.equal(sale.status, 201);
  const input = {
    revision: 0,
    description: 'Ajuste',
    paymentMethod: 'CASH',
    items: [{ productId: String(p._id), quantity: 1.5, priceCents: 20000 }],
  };
  assert.equal((await mutation(admin, 'patch', `/cash/sales/${sale.body._id}`, input)).status, 200);
  const savedOrder = await Order.findById(order.body._id);
  assert.equal(savedOrder.totalCents, 30000);
  assert.equal(savedOrder.items[0].quantity, 1.5);
  const [edit, close] = await Promise.all([
    mutation(admin, 'patch', `/cash/sales/${sale.body._id}`, {
      ...input,
      revision: 1,
      paymentMethod: 'CARD',
    }),
    mutation(admin, 'post', '/cash/close', { countedCents: 0, note: '' }),
  ]);
  assert.ok([200, 409].includes(edit.status));
  assert.equal(close.status, 200);
  const finalSale = await Sale.findById(sale.body._id);
  assert.equal(
    (await CashSession.findById(opening.body._id)).expectedCents,
    finalSale.paymentMethod === 'CASH' ? 30000 : 0,
  );
});

test('administrative expenses follow the selected business date and reconcile open and closed cash', async () => {
  assert.equal(await CashSession.countDocuments({ status: 'OPEN' }), 0);
  const closedBefore = await CashSession.find({ status: 'CLOSED' }).lean();
  const input = {
    idempotencyKey: randomUUID(),
    businessDate: '2026-02-10',
    amountCents: 12345,
    description: 'Servicio electricidad',
    category: 'SERVICES',
    paymentMethod: 'TRANSFER',
  };
  const r = await mutation(admin, 'post', '/finance/expenses', input);
  assert.equal(r.status, 201);
  assert.equal(r.body.cashSessionId, undefined);
  assert.equal((await mutation(admin, 'post', '/finance/expenses', input)).body._id, r.body._id);
  assert.equal(
    (await mutation(admin, 'post', '/finance/expenses', { ...input, amountCents: 1 })).status,
    409,
  );
  assert.equal(
    (
      await mutation(admin, 'post', '/finance/expenses', {
        ...input,
        idempotencyKey: randomUUID(),
        businessDate: '2026-02-30',
      })
    ).status,
    400,
  );
  assert.deepEqual(await CashSession.find({ status: 'CLOSED' }).lean(), closedBefore);
  const counter = request.agent(app);
  const login = await mutation(
    counter,
    'post',
    '/auth/login',
    { email: 'second@test.com', password: 'Test-password-123456' },
    '',
  );
  assert.equal(
    (await mutation(counter, 'post', '/finance/expenses', input, login.body.csrfToken)).status,
    403,
  );
  assert.equal(
    (await counter.get('/api/finance/reports?from=2026-02-01&to=2026-02-28')).status,
    403,
  );
  assert.equal(
    (await request(app).get('/api/finance/reports?from=2026-02-01&to=2026-02-28')).status,
    401,
  );
  const opening = await mutation(admin, 'post', '/cash/open', { openingCents: 10000 });
  assert.equal(
    (
      await mutation(admin, 'post', '/finance/expenses', {
        ...input,
        idempotencyKey: randomUUID(),
        category: 'SALARY',
      })
    ).status,
    201,
  );
  assert.equal((await admin.get('/api/cash/current')).body.summary.expectedCents, 10000);
  const daily = {
    ...input,
    businessDate: opening.body.businessDate,
    amountCents: 300,
    paymentMethod: 'CASH',
    idempotencyKey: randomUUID(),
  };
  const first = await mutation(admin, 'post', '/finance/expenses', daily);
  assert.equal(first.body.cashSessionId, opening.body._id);
  assert.equal((await admin.get('/api/cash/current')).body.summary.expectedCents, 9700);
  assert.equal(
    (await mutation(admin, 'post', '/cash/close', { countedCents: 10000, note: '' })).body
      .expectedCents,
    9700,
  );
  const late = { ...daily, idempotencyKey: randomUUID() };
  const lateExpense = await mutation(admin, 'post', '/finance/expenses', late);
  assert.equal(lateExpense.body.cashSessionId, opening.body._id);
  assert.equal(
    (await mutation(admin, 'post', '/finance/expenses', late)).body._id,
    lateExpense.body._id,
  );
  await mutation(admin, 'post', '/finance/expenses', {
    ...daily,
    idempotencyKey: randomUUID(),
    paymentMethod: 'CARD',
  });
  const cash = await CashSession.findById(opening.body._id);
  assert.equal(cash.expectedCents, 9400);
  assert.equal(cash.countedCents, 10000);
  assert.equal(cash.differenceCents, 600);
  assert.equal(cash.expenseTotalCents, 900);
  const detail = await admin.get('/api/cash/history/' + cash._id);
  assert.equal(detail.body.expenses.length, 3);
});

test('reports include every sale and both expense origins, respect local dates and paginate without truncating totals', async () => {
  const p = await Product.findOne({ unit: 'kg' });
  const base = {
    createdBy: (await User.findOne({ role: 'ADMIN' }))._id,
    items: [
      {
        productId: p._id,
        name: p.name,
        unit: 'kg',
        quantity: 1.25,
        priceCents: 10000,
        totalCents: 12500,
      },
    ],
    totalCents: 12500,
    paymentMethod: 'CASH',
  };
  await Sale.create(
    Array.from({ length: 27 }, (_, i) => ({
      ...base,
      idempotencyKey: randomUUID(),
      createdAt: new Date('2025-04-15T03:00:00Z'),
    })),
  );
  await Sale.create({
    ...base,
    idempotencyKey: randomUUID(),
    createdAt: new Date('2025-04-15T02:59:59Z'),
  });
  await Expense.create([
    {
      idempotencyKey: randomUUID(),
      category: 'DAILY',
      amountCents: 1000,
      paymentMethod: 'CASH',
      cashSessionId: (await CashSession.findOne())._id,
      createdAt: new Date('2025-04-15T03:00:00Z'),
    },
    {
      idempotencyKey: randomUUID(),
      category: 'SALARY',
      amountCents: 2000,
      paymentMethod: 'TRANSFER',
      businessDate: '2025-04-15',
    },
  ]);
  const r = await admin.get('/api/finance/reports?from=2025-04-15&to=2025-04-15');
  assert.equal(r.status, 200);
  assert.equal(r.body.sales.totals[0].count, 27);
  assert.equal(r.body.sales.totals[0].amountCents, 337500);
  assert.equal(r.body.sales.products[0].quantity, 33.75);
  assert.equal(r.body.sales.rows.length, 25);
  assert.equal(r.body.sales.rows[0].idempotencyKey, undefined);
  assert.equal(r.body.expenses.totals[0].amountCents, 3000);
  assert.equal(r.body.expenses.categories.length, 2);
  const second = await admin.get('/api/finance/reports?from=2025-04-15&to=2025-04-15&page=2');
  assert.equal(second.body.sales.rows.length, 2);
  assert.equal(second.body.sales.totals[0].count, 27);
  assert.ok(!r.body.sales.rows.some((s) => second.body.sales.rows.some((t) => t._id === s._id)));
  const month = await admin.get('/api/finance/reports?from=2025-04-01&to=2025-04-30');
  assert.equal(month.body.sales.totals[0].count, 28);
  assert.equal((await admin.get('/api/finance/reports?from=2025-04-30&to=2025-04-01')).status, 400);
  assert.equal((await admin.get('/api/finance/reports?from=2024-01-01&to=2026-01-01')).status, 400);
  const empty = await admin.get('/api/finance/reports?from=2020-01-01&to=2020-01-01');
  assert.deepEqual(empty.body.sales.totals, []);
  assert.deepEqual(empty.body.expenses.rows, []);
});

test('sector profiles manage only their own production orders and retain history', async () => {
  const sectorApp = createApp(config);
  const admin = request.agent(sectorApp);
  const adminLogin = await mutation(
    admin,
    'post',
    '/auth/login',
    { email: 'admin@test.com', password: 'Test-password-123456' },
    '',
  );
  csrf = adminLogin.body.csrfToken;
  const cashier = request.agent(sectorApp);
  const counterLogin = await mutation(
    cashier,
    'post',
    '/auth/login',
    { email: 'second@test.com', password: 'Test-password-123456' },
    '',
  );
  const cashierCsrf = counterLogin.body.csrfToken;
  const roles = ['CUADRA', 'SANDWICHERIA', 'COCINA', 'PASTELERIA'];
  for (const role of roles) {
    const email = `${role.toLowerCase()}@test.com`;
    assert.equal(
      (
        await mutation(admin, 'post', '/users', {
          name: role,
          email,
          password: 'Test-password-123456',
          role,
        })
      ).status,
      201,
    );
    const agent = request.agent(sectorApp);
    const login = await mutation(
      agent,
      'post',
      '/auth/login',
      { email, password: 'Test-password-123456' },
      '',
    );
    const token = login.body.csrfToken;
    assert.equal(login.body.user.role, role);
    for (const path of [
      '/cash/current',
      '/products',
      '/orders',
      '/users',
      '/settings',
      '/finance/reports',
      '/audit',
    ]) {
      assert.equal((await agent.get(`/api${path}`)).status, 403, `${role}: ${path}`);
    }
    const input = {
      sector: role,
      customerName: '',
      product: 'Pedido especial',
      description: 'Indicaciones de preparación',
      quantity: 2,
    };
    const created = await mutation(cashier, 'post', '/production-orders', input, cashierCsrf);
    assert.equal(created.status, 201);
    assert.equal(created.body.customerName, '');
    const orderId = created.body._id;
    assert.equal(created.body.sourceRole, 'MOSTRADOR');
    const other = roles.find((r) => r !== role);
    const foreign = await mutation(admin, 'post', '/production-orders', {
      ...input,
      sector: other,
      customerName: 'Cliente',
    });
    assert.equal(foreign.status, 201);
    const listed = await agent.get('/api/production-orders');
    assert.equal(listed.status, 200);
    assert.ok(listed.body.every((o) => o.sector === role));
    assert.ok(listed.body.some((o) => o._id === orderId));
    assert.equal((await agent.get(`/api/production-orders?sector=${other}`)).status, 403);
    assert.equal(
      (
        await mutation(
          agent,
          'post',
          '/production-orders',
          { ...input, sector: other, customerName: 'Cliente' },
          token,
        )
      ).status,
      403,
    );
    assert.equal(
      (await mutation(agent, 'patch', `/production-orders/${foreign.body._id}`, input, token))
        .status,
      404,
    );
    assert.equal(
      (
        await mutation(
          agent,
          'patch',
          `/production-orders/${foreign.body._id}/status`,
          { status: 'READY' },
          token,
        )
      ).status,
      404,
    );
    assert.equal(
      (
        await mutation(
          agent,
          'patch',
          `/production-orders/${orderId}`,
          { ...input, description: 'Sin sal' },
          token,
        )
      ).status,
      200,
    );
    assert.equal(
      (
        await mutation(
          agent,
          'patch',
          `/production-orders/${orderId}/status`,
          { status: 'COMPLETED' },
          token,
        )
      ).status,
      409,
    );
    for (const status of ['CONFIRMED', 'READY', 'COMPLETED']) {
      assert.equal(
        (await mutation(agent, 'patch', `/production-orders/${orderId}/status`, { status }, token))
          .status,
        200,
      );
    }
    const history = await agent.get('/api/production-orders?view=history');
    const finished = history.body.find((o) => o._id === orderId);
    assert.deepEqual(
      finished.history.map((e) => e.status),
      ['PENDING', 'EDITED', 'CONFIRMED', 'READY', 'COMPLETED'],
    );
    assert.equal(
      (await mutation(agent, 'patch', `/production-orders/${orderId}`, input, token)).status,
      409,
    );
    const own = await mutation(agent, 'post', '/production-orders', input, token);
    assert.equal(own.status, 201);
    assert.equal(
      (
        await mutation(
          agent,
          'patch',
          `/production-orders/${own.body._id}/status`,
          { status: 'CANCELLED' },
          token,
        )
      ).status,
      200,
    );
    assert.ok(
      (await agent.get('/api/production-orders?view=history')).body.some(
        (o) => o._id === own.body._id,
      ),
    );
    assert.equal(
      (await agent.get('/api/production-orders')).body.some((o) => o._id === own.body._id),
      false,
    );
  }
});

test('production options expose active products and the scheduled menu to sector users', async () => {
  const { WeeklyMenu } = await import('../src/models.js');
  const { emptyMenu } = await import('../src/modules/menus.js');
  const isolated = createApp(config);
  const agent = request.agent(isolated);
  const login = await mutation(
    agent,
    'post',
    '/auth/login',
    {
      email: 'cuadra@test.com',
      password: 'Test-password-123456',
    },
    '',
  );
  assert.equal(login.status, 200);
  assert.equal((await agent.get('/api/products')).status, 403);
  const menu = emptyMenu('2035-01-01');
  menu.days[0].caloric = 'Pollo con papas';
  menu.days[0].light = 'Ensalada con pollo';
  menu.days[0].sandwiches = 'Jamón y queso';
  menu.vegetarian = 'Tarta de verduras';
  menu.salads = 'Ensalada mixta';
  menu.notes = 'Consultar ingredientes';
  menu.days[1].closed = true;
  menu.days[1].caloric = 'No debe ofrecerse';
  const savedMenu = await WeeklyMenu.create(menu);
  const rows = await Product.create([
    {
      name: 'Bizcochos por kilo',
      category: 'Panadería',
      unit: 'kg',
      priceCents: 5000,
      active: true,
      webVisible: false,
    },
    { name: 'Producto inactivo', unit: 'unidad', active: false },
    { name: 'Producto eliminado', unit: 'unidad', active: true, deleted: true },
  ]);
  try {
    const response = await agent.get('/api/production-orders/options?date=2035-01-01');
    assert.equal(response.status, 200);
    assert.equal(response.body.date, '2035-01-01');
    const product = response.body.options.find((o) => o.id === String(rows[0]._id));
    assert.equal(product.unit, 'kg');
    assert.ok(response.body.options.every((option) => !('priceCents' in option)));
    assert.equal(response.body.menu.notes, 'Consultar ingredientes');
    assert.equal(response.body.menu.days.length, 6);
    assert.equal(response.body.menu.days[1].closed, true);
    assert.equal(response.body.menu.vegetarian, menu.vegetarian);
    assert.equal(response.body.menu.salads, menu.salads);
    for (const row of rows.slice(1))
      assert.ok(!response.body.options.some((o) => o.id === String(row._id)));
    assert.deepEqual(
      response.body.options.filter((o) => o.source === 'menu').map((o) => o.name),
      [
        'Menú calórico: Pollo con papas',
        'Menú light: Ensalada con pollo',
        'Sándwiches: Jamón y queso',
        'Opciones vegetarianas: Tarta de verduras',
        'Ensaladas: Ensalada mixta',
      ],
    );
    for (const date of ['2035-01-02', '2035-01-07', '2035-01-08']) {
      const result = await agent.get(`/api/production-orders/options?date=${date}`);
      assert.equal(result.status, 200);
      assert.ok(!result.body.options.some((o) => o.source === 'menu'));
    }
    assert.equal((await agent.get('/api/production-orders/options?date=2035-02-30')).status, 400);
    assert.equal((await request(isolated).get('/api/production-orders/options')).status, 401);
    const chosen = response.body.options.find((o) => o.source === 'menu');
    const order = await mutation(
      agent,
      'post',
      '/production-orders',
      {
        sector: 'CUADRA',
        customerName: '',
        product: chosen.name,
        unit: chosen.unit,
        quantity: 2,
        description: '',
        scheduledDate: response.body.date,
      },
      login.body.csrfToken,
    );
    assert.equal(order.status, 201);
    assert.equal(order.body.product, chosen.name);
  } finally {
    await WeeklyMenu.deleteOne({ _id: savedMenu._id });
    await Product.deleteMany({ _id: { $in: rows.map((row) => row._id) } });
  }
});

test('production units persist through edits and history and validate supported values', async () => {
  const admin = request.agent(createApp(config));
  const login = await mutation(
    admin,
    'post',
    '/auth/login',
    { email: 'admin@test.com', password: 'Test-password-123456' },
    '',
  );
  assert.equal(login.status, 200);
  const mutate = (method, path, body) => mutation(admin, method, path, body, login.body.csrfToken);
  const input = {
    sector: 'CUADRA',
    customerName: '',
    product: 'Bizcochos',
    description: '',
    quantity: 1.5,
  };
  const legacy = await mutate('post', '/production-orders', input);
  assert.equal(legacy.status, 201);
  assert.equal(legacy.body.unit, 'unidad');
  for (const unit of ['unidad', 'docena', 'kg']) {
    const created = await mutate('post', '/production-orders', { ...input, unit });
    assert.equal(created.status, 201);
    assert.equal(created.body.unit, unit);
    const path = `/production-orders/${created.body._id}`;
    const edited = await mutate('patch', path, { ...input, quantity: 2.5 });
    assert.equal(edited.status, 200);
    assert.equal(edited.body.unit, unit);
    assert.equal(edited.body.quantity, 2.5);
    const changed = await mutate('patch', path, { ...input, unit: 'kg' });
    assert.equal(changed.status, 200);
    assert.equal(changed.body.unit, 'kg');
    const invalid = await mutate('patch', path, { ...input, unit: 'invalid' });
    assert.equal(invalid.status, 400);
    assert.equal((await mutate('patch', `${path}/status`, { status: 'CANCELLED' })).status, 200);
    const history = await admin.get('/api/production-orders?sector=CUADRA&view=history');
    assert.equal(history.body.find((order) => order._id === created.body._id).unit, 'kg');
  }
  for (const unit of ['', 'litro', null]) {
    assert.equal((await mutate('post', '/production-orders', { ...input, unit })).status, 400);
  }
});

test('production scheduling validates dates, filters days and counts all records within sector permissions', async () => {
  const { ProductionOrder } = await import('../src/models.js');
  const isolatedApp = createApp(config);
  const agent = request.agent(isolatedApp);
  const login = await mutation(
    agent,
    'post',
    '/auth/login',
    { email: 'admin@test.com', password: 'Test-password-123456' },
    '',
  );
  const token = login.body.csrfToken;
  const currentDate = new Intl.DateTimeFormat('en-CA', {
    timeZone: config.timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
  const input = {
    sector: 'CUADRA',
    customerName: '',
    product: 'Fugazzas programadas',
    description: '',
    quantity: 2,
    scheduledDate: '2030-02-28',
  };
  for (const date of ['2030-02-30', '2030-13-01', 'mañana', '2030-2-1']) {
    assert.equal(
      (
        await mutation(
          agent,
          'post',
          '/production-orders',
          { ...input, scheduledDate: date },
          token,
        )
      ).status,
      400,
    );
  }
  const created = await mutation(agent, 'post', '/production-orders', input, token);
  assert.equal(created.status, 201);
  assert.equal(created.body.scheduledDate, input.scheduledDate);
  const edited = await mutation(
    agent,
    'patch',
    `/production-orders/${created.body._id}`,
    { ...input, scheduledDate: '2030-03-01' },
    token,
  );
  assert.equal(edited.status, 200);
  assert.equal(edited.body.scheduledDate, '2030-03-01');
  assert.equal(
    (await agent.get('/api/production-orders?scheduledDate=2030-02-28')).body.some(
      (o) => o._id === created.body._id,
    ),
    false,
  );
  assert.ok(
    (await agent.get('/api/production-orders?scheduledDate=2030-03-01')).body.some(
      (o) => o._id === created.body._id,
    ),
  );
  assert.equal((await agent.get('/api/production-orders?scheduledDate=2030-02-30')).status, 400);
  const before = (await agent.get('/api/production-orders/summary')).body;
  const baseline = before.sectors.find((s) => s.sector === 'CUADRA');
  assert.equal(before.date, currentDate);
  assert.equal(before.sectors.length, 4);
  const records = await ProductionOrder.insertMany([
    ...Array.from({ length: 55 }, () => ({
      ...input,
      scheduledDate: currentDate,
      status: 'PENDING',
    })),
    { ...input, scheduledDate: currentDate, status: 'CONFIRMED' },
    { ...input, scheduledDate: currentDate, status: 'READY' },
    { ...input, scheduledDate: currentDate, status: 'COMPLETED' },
    { ...input, scheduledDate: currentDate, status: 'CANCELLED' },
    { ...input, scheduledDate: null, status: 'PENDING' },
  ]);
  try {
    const summary = (await agent.get('/api/production-orders/summary')).body.sectors.find(
      (s) => s.sector === 'CUADRA',
    );
    assert.equal(summary.pending, baseline.pending + 58);
    assert.equal(summary.current, baseline.current + 57);
    assert.equal(summary.completed, baseline.completed + 1);
    assert.equal(
      (await agent.get(`/api/production-orders?sector=CUADRA&scheduledDate=${currentDate}`)).body
        .length,
      50,
    );
    const sectorAgent = request.agent(isolatedApp);
    const sectorLogin = await mutation(
      sectorAgent,
      'post',
      '/auth/login',
      { email: 'cuadra@test.com', password: 'Test-password-123456' },
      '',
    );
    assert.equal(sectorLogin.status, 200);
    const scoped = await sectorAgent.get('/api/production-orders/summary');
    assert.equal(scoped.status, 200);
    assert.deepEqual(scoped.body.sectors, [summary]);
    assert.equal(
      (await sectorAgent.get('/api/production-orders?sector=COCINA&scheduledDate=2030-03-01'))
        .status,
      403,
    );
    assert.equal((await request(isolatedApp).get('/api/production-orders/summary')).status, 401);
  } finally {
    await ProductionOrder.deleteMany({ _id: { $in: records.map((o) => o._id) } });
  }
});

test('supplier requests support every profile, scoped summaries, urgency and managed purchase lifecycle', async () => {
  const { SupplierOrder } = await import('../src/models.js');
  const supplierApp = createApp(config);
  const adminAgent = request.agent(supplierApp);
  const adminLogin = await mutation(
    adminAgent,
    'post',
    '/auth/login',
    { email: 'admin@test.com', password: 'Test-password-123456' },
    '',
  );
  const adminToken = adminLogin.body.csrfToken;
  const counter = request.agent(supplierApp);
  const counterLogin = await mutation(
    counter,
    'post',
    '/auth/login',
    { email: 'second@test.com', password: 'Test-password-123456' },
    '',
  );
  const counterToken = counterLogin.body.csrfToken;
  assert.equal((await request(supplierApp).get('/api/supplier-orders')).status, 401);
  assert.equal((await request(supplierApp).get('/api/supplier-orders/summary')).status, 401);
  const input = {
    sector: 'CUADRA',
    supplier: 'Molino',
    product: 'Harina',
    quantity: 25,
    unit: 'kg',
    description: 'Sin stock',
    priority: 2,
  };
  for (const role of ['COCINA', 'CUADRA', 'PASTELERIA', 'SANDWICHERIA']) {
    const agent = request.agent(supplierApp);
    const login = await mutation(
      agent,
      'post',
      '/auth/login',
      { email: `${role.toLowerCase()}@test.com`, password: 'Test-password-123456' },
      '',
    );
    const token = login.body.csrfToken;
    assert.equal(login.status, 200);
    const created = await mutation(
      agent,
      'post',
      '/supplier-orders',
      { ...input, sector: role },
      token,
    );
    assert.equal(created.status, 201);
    assert.equal(created.body.status, 'PENDING');
    assert.equal(
      (await mutation(agent, 'post', '/supplier-orders', { ...input, sector: 'ADMIN' }, token))
        .status,
      403,
    );
    assert.equal((await agent.get('/api/supplier-orders?sector=ADMIN')).status, 403);
    assert.equal(
      (
        await mutation(
          agent,
          'patch',
          `/supplier-orders/${created.body._id}/status`,
          { status: 'ORDERED' },
          token,
        )
      ).status,
      403,
    );
    assert.equal(
      (
        await mutation(
          agent,
          'patch',
          `/supplier-orders/${created.body._id}`,
          { ...input, sector: role, quantity: 30 },
          token,
        )
      ).status,
      200,
    );
    const list = (await agent.get('/api/supplier-orders')).body;
    assert.ok(list.items.every((o) => o.sector === role));
    const summary = (await agent.get('/api/supplier-orders/summary')).body;
    assert.equal(summary.sectors.length, 1);
    assert.equal(summary.sectors[0].sector, role);
    assert.equal(summary.totals.pending, 1);
    assert.equal(summary.totals.urgent, 1);
    const other = await mutation(
      adminAgent,
      'post',
      '/supplier-orders',
      { ...input, sector: 'ADMIN' },
      adminToken,
    );
    assert.equal(
      (
        await mutation(
          agent,
          'patch',
          `/supplier-orders/${other.body._id}`,
          { ...input, sector: role },
          token,
        )
      ).status,
      404,
    );
    assert.equal(
      (
        await mutation(
          counter,
          'patch',
          `/supplier-orders/${created.body._id}/status`,
          { status: 'COMPLETED' },
          counterToken,
        )
      ).status,
      409,
    );
    assert.equal(
      (
        await mutation(
          counter,
          'patch',
          `/supplier-orders/${created.body._id}/status`,
          { status: 'ORDERED' },
          counterToken,
        )
      ).status,
      200,
    );
    assert.equal(
      (
        await mutation(
          agent,
          'patch',
          `/supplier-orders/${created.body._id}`,
          { ...input, sector: role },
          token,
        )
      ).status,
      409,
    );
    assert.equal((await agent.get('/api/supplier-orders/summary')).body.totals.active, 1);
    const completed = await mutation(
      adminAgent,
      'patch',
      `/supplier-orders/${created.body._id}/status`,
      { status: 'COMPLETED' },
      adminToken,
    );
    assert.equal(completed.status, 200);
    assert.deepEqual(
      completed.body.history.map((e) => e.status),
      ['PENDING', 'EDITED', 'ORDERED', 'COMPLETED'],
    );
    assert.equal((await agent.get('/api/supplier-orders/summary')).body.totals.urgent, 0);
    assert.equal((await agent.get('/api/supplier-orders?status=COMPLETED')).body.total, 1);
    assert.equal(
      (
        await mutation(
          counter,
          'patch',
          `/supplier-orders/${created.body._id}/status`,
          { status: 'ORDERED' },
          counterToken,
        )
      ).status,
      409,
    );
  }
  const own = await mutation(
    counter,
    'post',
    '/supplier-orders',
    { ...input, sector: 'MOSTRADOR', priority: 1 },
    counterToken,
  );
  assert.equal(own.status, 201);
  assert.equal(
    (
      await mutation(
        counter,
        'patch',
        `/supplier-orders/${own.body._id}/status`,
        { status: 'CANCELLED' },
        counterToken,
      )
    ).status,
    200,
  );
  assert.equal((await counter.get('/api/supplier-orders?status=CANCELLED')).body.total, 1);
  for (const invalid of [{ quantity: 0 }, { priority: 3 }, { status: 'COMPLETED' }, { unit: '' }]) {
    assert.equal(
      (await mutation(counter, 'post', '/supplier-orders', { ...input, ...invalid }, counterToken))
        .status,
      400,
    );
  }
  const baseline = (await counter.get('/api/supplier-orders/summary')).body;
  const fixtures = await SupplierOrder.insertMany(
    Array.from({ length: 55 }, (_, i) => ({
      ...input,
      status: 'PENDING',
      priority: i < 52 ? 2 : 0,
    })),
  );
  try {
    const summary = (await counter.get('/api/supplier-orders/summary')).body;
    assert.equal(summary.sectors.length, 6);
    assert.equal(summary.totals.pending, baseline.totals.pending + 55);
    assert.equal(summary.totals.urgent, baseline.totals.urgent + 52);
    const first = (await counter.get('/api/supplier-orders?sector=CUADRA')).body;
    assert.equal(first.total, 55);
    assert.equal(first.items.length, 50);
    assert.ok(first.items.every((o) => o.priority === 2));
    assert.equal(
      (await counter.get('/api/supplier-orders?sector=CUADRA&page=2')).body.items.length,
      5,
    );
    assert.equal(
      (await counter.get('/api/supplier-orders?sector=CUADRA&priority=2')).body.total,
      52,
    );
  } finally {
    await SupplierOrder.deleteMany({ _id: { $in: fixtures.map((o) => o._id) } });
  }
});

test('product images persist separately, stay small, reorder and obey catalog permissions', async () => {
  // Earlier coverage deliberately disables this account; restore it for role checks.
  await User.updateOne({ email: 'cash@test.com' }, { active: true });
  csrf = (await admin.get('/api/auth/me')).body.csrfToken;
  const { default: sharp } = await import('sharp');
  const { ProductImage } = await import('../src/models.js');
  const photo = await sharp({
    create: { width: 1600, height: 900, channels: 3, background: '#8b013f' },
  })
    .png()
    .toBuffer();
  const data = `data:image/png;base64,${photo.toString('base64')}`;
  const fields = {
    name: 'Producto con fotos',
    description: 'Prueba',
    category: 'Pruebas',
    priceCents: 12300,
    unit: 'unidad',
    active: true,
    featured: false,
  };
  assert.equal(
    (await mutation(cashier, 'post', '/products', { ...fields, images: [data] }, cashierCsrf))
      .status,
    403,
  );
  assert.equal(
    (await mutation(admin, 'post', '/products', { ...fields, images: Array(7).fill(data) })).status,
    400,
  );
  assert.equal(
    (
      await mutation(admin, 'post', '/products', {
        ...fields,
        images: ['data:image/png;base64,YmFk'],
      })
    ).status,
    400,
  );
  let r = await mutation(admin, 'post', '/products', { ...fields, images: [data, data] });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  const productId = r.body._id;
  const [first, second] = r.body.images;
  assert.equal(await ProductImage.countDocuments({ productId }), 2);
  const stored = await ProductImage.findById(first).select('+data');
  assert.ok(stored.bytes <= 250000);
  assert.ok(stored.width <= 1200);
  assert.equal((await sharp(stored.data).metadata()).format, 'webp');
  const imagePath = `/api/public/products/${productId}/images/${first}`;
  r = await request(app).get(imagePath);
  assert.equal(r.status, 200);
  assert.match(r.headers['content-type'], /image\/webp/);
  assert.match(r.headers['cache-control'], /max-age/);
  assert.equal(
    (await request(app).get(imagePath).set('If-None-Match', r.headers.etag)).status,
    304,
  );
  r = await request(app).get('/api/public/catalog');
  const listed = r.body.products.find((p) => p._id === productId);
  assert.deepEqual(listed.images, [first, second]);
  assert.ok(JSON.stringify(listed).length < 1000);
  r = await mutation(admin, 'put', `/products/${productId}`, {
    ...fields,
    images: [second, first],
  });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.images, [second, first]);
  r = await mutation(admin, 'put', `/products/${productId}`, { ...fields, priceCents: 23400 });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.images, [second, first]);
  assert.equal(
    (await mutation(admin, 'post', '/products', { ...fields, images: [first] })).status,
    400,
  );
  assert.equal(
    (await mutation(admin, 'put', `/products/${productId}`, { ...fields, images: [second] }))
      .status,
    200,
  );
  assert.equal(await ProductImage.countDocuments({ productId }), 1);
  assert.equal((await request(app).get(imagePath)).status, 404);
  assert.equal(
    (
      await mutation(
        cashier,
        'patch',
        `/products/${productId}/status`,
        { active: false },
        cashierCsrf,
      )
    ).status,
    403,
  );
  assert.equal(
    (await mutation(admin, 'patch', `/products/${productId}/status`, { active: false })).status,
    200,
  );
  assert.equal(
    (await request(app).get(`/api/public/products/${productId}/images/${second}`)).status,
    404,
  );
  assert.equal((await admin.get(`/api/products/${productId}/images/${second}`)).status, 200);
  assert.equal(
    (await mutation(admin, 'patch', `/products/${productId}/status`, { active: true })).status,
    200,
  );
  const historical = await Order.create({
    customerName: 'Historial',
    phone: '1123456789',
    items: [
      {
        productId,
        name: fields.name,
        unit: 'unidad',
        quantity: 1,
        priceCents: 12300,
        totalCents: 12300,
      },
    ],
    totalCents: 12300,
  });
  assert.equal(
    (await mutation(cashier, 'delete', `/products/${productId}`, {}, cashierCsrf)).status,
    403,
  );
  assert.equal((await mutation(admin, 'delete', `/products/${productId}`, {})).status, 200);
  assert.equal(await ProductImage.countDocuments({ productId }), 0);
  assert.equal(
    (await admin.get('/api/products')).body.some((p) => p._id === productId),
    false,
  );
  assert.equal((await Order.findById(historical._id)).totalCents, 12300);
  assert.ok(await Product.findById(productId));
  assert.equal(
    (await mutation(admin, 'patch', `/products/${productId}/status`, { active: true })).status,
    404,
  );
  assert.equal((await mutation(admin, 'put', `/products/${productId}`, fields)).status, 404);
});

test('configurable payments and manual sales preserve totals, history and permissions', async () => {
  if (!(await CashSession.exists({ status: 'OPEN' })))
    assert.equal((await mutation(admin, 'post', '/cash/open', { openingCents: 1000 })).status, 201);
  assert.equal(
    (await mutation(cashier, 'post', '/payment-methods', { label: 'Wallet' }, cashierCsrf)).status,
    403,
  );
  const added = await mutation(admin, 'post', '/payment-methods', { label: 'Wallet' });
  assert.equal(added.status, 201);
  const code = added.body.find((m) => m.label === 'Wallet').code;
  const input = {
    idempotencyKey: randomUUID(),
    items: [{ productId: '000000000000000000000001', quantity: 1 }],
    manualAmountCents: 12345,
    description: 'Venta especial',
    paymentMethod: code,
  };
  for (const description of [undefined, '', 'Pedidos Ya:']) {
    const result = await mutation(
      cashier,
      'post',
      '/cash/sales',
      {
        ...input,
        idempotencyKey: randomUUID(),
        description,
      },
      cashierCsrf,
    );
    assert.equal(result.status, 201);
    assert.equal(result.body.description, description || '');
    assert.equal(result.body.totalCents, 12345);
  }
  assert.equal(
    (
      await mutation(
        cashier,
        'post',
        '/cash/sales',
        { ...input, manualAmountCents: 0 },
        cashierCsrf,
      )
    ).status,
    400,
  );
  const sold = await mutation(cashier, 'post', '/cash/sales', input, cashierCsrf);
  assert.equal(sold.status, 201);
  assert.equal(sold.body.totalCents, 12345);
  assert.equal(sold.body.items[0].name, 'Venta libre');
  const summary = summarize(1000, [sold.body]);
  assert.equal(summary.totalCents, 12345);
  assert.equal(summary.expectedCents, 1000);
  assert.equal(summary[code], 12345);
  assert.equal(
    (await mutation(admin, 'patch', `/payment-methods/${code}`, { active: false })).status,
    200,
  );
  const retry = await mutation(cashier, 'post', '/cash/sales', input, cashierCsrf);
  assert.equal(retry.status, 201);
  assert.equal(retry.body._id, sold.body._id);
  assert.equal(
    (
      await mutation(
        cashier,
        'post',
        '/cash/sales',
        { ...input, idempotencyKey: randomUUID() },
        cashierCsrf,
      )
    ).status,
    409,
  );
  const edited = await mutation(admin, 'patch', `/cash/sales/${sold.body._id}`, {
    revision: 0,
    description: '',
    paymentMethod: code,
    items: [{ productId: '000000000000000000000001', quantity: 1, priceCents: 15000 }],
  });
  assert.equal(edited.status, 200);
  assert.equal(edited.body.totalCents, 15000);
  assert.equal(edited.body.description, '');
  assert.equal(
    (await mutation(admin, 'patch', `/payment-methods/${code}`, { active: true })).status,
    200,
  );
});

test('configuration ABM renames and deletes options, protects history and the final active option', async () => {
  const original = await Settings.findById('store').lean();
  try {
    const payment = await mutation(admin, 'post', '/payment-methods', { label: 'Pago ABM' });
    const category = await mutation(admin, 'post', '/expense-categories', { label: 'Gasto ABM' });
    assert.equal(payment.status, 201);
    assert.equal(category.status, 201);
    const paymentCode = payment.body.at(-1).code;
    const categoryCode = category.body.at(-1).code;
    const input = {
      idempotencyKey: randomUUID(),
      businessDate: '2026-11-18',
      amountCents: 1500,
      description: 'Historial ABM',
      category: categoryCode,
      paymentMethod: paymentCode,
    };
    const expense = await mutation(admin, 'post', '/finance/expenses', input);
    assert.equal(expense.status, 201);
    for (const [path, code] of [
      ['/payment-methods', paymentCode],
      ['/expense-categories', categoryCode],
    ]) {
      assert.equal(
        (await mutation(cashier, 'delete', `${path}/${code}`, {}, cashierCsrf)).status,
        403,
      );
      assert.equal(
        (await mutation(cashier, 'patch', `${path}/${code}`, { label: 'Sin permiso' }, cashierCsrf))
          .status,
        403,
      );
      assert.equal((await mutation(admin, 'patch', `${path}/${code}`, {})).status, 400);
      assert.equal((await mutation(admin, 'patch', `${path}/${code}`, { label: ' ' })).status, 400);
      assert.equal(
        (await mutation(admin, 'patch', `${path}/${code}`, { label: 'Nombre editado' })).status,
        200,
      );
      const existing = (await admin.get('/api' + path)).body.find(
        (row) => row.code !== code && !row.deleted,
      );
      assert.equal(
        (await mutation(admin, 'patch', `${path}/${code}`, { label: existing.label.toUpperCase() }))
          .status,
        409,
      );
      const removed = await mutation(admin, 'delete', `${path}/${code}`, {});
      assert.equal(removed.status, 200);
      const tombstone = (await admin.get('/api' + path)).body.find((row) => row.code === code);
      assert.equal(tombstone.deleted, true);
      assert.equal(tombstone.active, false);
      assert.equal(tombstone.label, 'Nombre editado');
      assert.equal(
        (await mutation(admin, 'patch', `${path}/${code}`, { active: true })).status,
        404,
      );
      assert.equal((await mutation(admin, 'delete', `${path}/${code}`, {})).status, 404);
      assert.equal((await mutation(admin, 'delete', `${path}/missing`, {})).status, 404);
      const recreated = await mutation(admin, 'post', path, { label: 'Nombre editado' });
      assert.equal(recreated.status, 201);
      assert.notEqual(recreated.body.at(-1).code, code);
      const active = recreated.body.filter((row) => row.active && !row.deleted);
      for (const row of active.slice(1))
        assert.equal((await mutation(admin, 'delete', `${path}/${row.code}`, {})).status, 200);
      assert.equal((await mutation(admin, 'delete', `${path}/${active[0].code}`, {})).status, 400);
    }
    const stored = await Expense.findById(expense.body._id);
    assert.equal(stored.category, categoryCode);
    assert.equal(stored.paymentMethod, paymentCode);
    assert.equal(stored.amountCents, 1500);
    assert.equal(
      (
        await mutation(admin, 'post', '/finance/expenses', {
          ...input,
          idempotencyKey: randomUUID(),
        })
      ).status,
      409,
    );
  } finally {
    await Settings.findByIdAndUpdate('store', {
      $set: {
        paymentMethods: original.paymentMethods,
        expenseCategories: original.expenseCategories,
      },
    });
  }
});

test('payment discounts are admin-only, calculated server-side and preserved on retry and edit', async () => {
  const discountApp = createApp(config);
  const admin = request.agent(discountApp);
  const cashier = request.agent(discountApp);
  const login = (agent, email) =>
    agent
      .post('/api/auth/login')
      .set('Origin', origin)
      .send({ email, password: 'Test-password-123456' });
  const adminToken = (await login(admin, 'admin@test.com')).body.csrfToken;
  const cashierCsrf = (await login(cashier, 'second@test.com')).body.csrfToken;
  const mutation = (agent, method, path, body, token = adminToken) =>
    agent[method](`/api${path}`).set('Origin', origin).set('X-CSRF-Token', token).send(body);

  if (!(await CashSession.exists({ status: 'OPEN' })))
    await mutation(admin, 'post', '/cash/open', { openingCents: 0 });
  const added = await mutation(admin, 'post', '/payment-methods', { label: 'Descuento prueba' });
  const code = added.body.at(-1).code;
  const path = `/payment-methods/${code}`;
  assert.equal(
    (
      await mutation(
        cashier,
        'patch',
        path,
        { discountEnabled: true, discountPercent: 10 },
        cashierCsrf,
      )
    ).status,
    403,
  );
  for (const percent of [-1, 101, 1.111, '10'])
    assert.equal((await mutation(admin, 'patch', path, { discountPercent: percent })).status, 400);
  assert.equal((await mutation(admin, 'patch', path, { discountEnabled: true })).status, 400);
  assert.equal(
    (await mutation(admin, 'patch', path, { discountEnabled: true, discountPercent: 12.5 })).status,
    200,
  );
  await mutation(admin, 'patch', path, { label: 'Descuento renombrado' });
  const input = {
    idempotencyKey: randomUUID(),
    paymentMethod: code,
    items: [{ productId: '000000000000000000000001', quantity: 1 }],
    manualAmountCents: 12345,
  };
  const created = await mutation(cashier, 'post', '/cash/sales', input, cashierCsrf);
  assert.equal(created.status, 201);
  assert.equal(created.body.subtotalCents, 12345);
  assert.equal(created.body.discountPercent, 12.5);
  assert.equal(created.body.discountCents, 1543);
  assert.equal(created.body.totalCents, 10802);
  assert.equal(summarize(0, [created.body]).totalCents, 10802);
  assert.equal(
    (
      await mutation(
        cashier,
        'post',
        '/cash/sales',
        { ...input, idempotencyKey: randomUUID(), discountPercent: 99 },
        cashierCsrf,
      )
    ).status,
    400,
  );
  await mutation(admin, 'patch', path, { discountEnabled: false });
  const retry = await mutation(cashier, 'post', '/cash/sales', input, cashierCsrf);
  assert.equal(retry.body._id, created.body._id);
  assert.equal(retry.body.totalCents, 10802);
  const full = await mutation(
    cashier,
    'post',
    '/cash/sales',
    { ...input, idempotencyKey: randomUUID() },
    cashierCsrf,
  );
  assert.equal(full.body.totalCents, 12345);
  const edit = {
    revision: 0,
    description: 'Correcci�n',
    paymentMethod: code,
    items: [{ productId: '000000000000000000000001', quantity: 1, priceCents: 20000 }],
  };
  const edited = await mutation(admin, 'patch', `/cash/sales/${created.body._id}`, edit);
  assert.equal(edited.status, 200);
  assert.equal(edited.body.totalCents, 17500);
  const changed = await mutation(admin, 'patch', `/cash/sales/${created.body._id}`, {
    ...edit,
    revision: 1,
    paymentMethod: 'CASH',
  });
  assert.equal(changed.status, 200);
  assert.equal(changed.body.totalCents, 20000);
  await mutation(admin, 'patch', path, { discountEnabled: true, discountPercent: 10 });
  const order = await Order.create({
    customerName: 'Descuento',
    items: [
      {
        productId: products[0]._id,
        name: 'Producto',
        unit: 'unidad',
        quantity: 1,
        priceCents: 10001,
        totalCents: 10001,
      },
    ],
    totalCents: 10001,
  });
  const paid = await mutation(admin, 'post', '/cash/sales', {
    idempotencyKey: randomUUID(),
    paymentMethod: code,
    orderId: String(order._id),
    items: [{ productId: String(products[0]._id), quantity: 1 }],
  });
  assert.equal(paid.status, 201);
  assert.equal(paid.body.totalCents, 9001);
  assert.equal((await Order.findById(order._id)).totalCents, 10001);
  // Pedidos Ya is excluded by default, independently of the description.
  const deliveryInput = {
    ...input,
    idempotencyKey: randomUUID(),
    salesChannel: 'PEDIDOS_YA',
    description: 'Delivery',
  };
  const delivery = await mutation(cashier, 'post', '/cash/sales', deliveryInput, cashierCsrf);
  assert.equal(delivery.status, 201);
  assert.equal(delivery.body.totalCents, 12345);
  assert.equal(delivery.body.salesChannel, 'PEDIDOS_YA');
  assert.equal(delivery.body.discountPercent, 0);
  assert.equal(
    (await mutation(cashier, 'patch', path, { discountPedidosYa: true }, cashierCsrf)).status,
    403,
  );
  assert.equal((await mutation(admin, 'patch', path, { discountPedidosYa: 'yes' })).status, 400);
  assert.equal((await mutation(admin, 'patch', path, { discountPedidosYa: true })).status, 200);
  const included = await mutation(
    cashier,
    'post',
    '/cash/sales',
    { ...deliveryInput, idempotencyKey: randomUUID() },
    cashierCsrf,
  );
  assert.equal(included.body.totalCents, 11110);
  const retriedDelivery = await mutation(
    cashier,
    'post',
    '/cash/sales',
    deliveryInput,
    cashierCsrf,
  );
  assert.equal(retriedDelivery.body.totalCents, 12345);
  const editedDelivery = await mutation(admin, 'patch', `/cash/sales/${delivery.body._id}`, {
    ...edit,
    paymentMethod: code,
    description: 'Changed description',
  });
  assert.equal(editedDelivery.status, 200);
  assert.equal(editedDelivery.body.totalCents, 20000);
  assert.equal(editedDelivery.body.salesChannel, 'PEDIDOS_YA');
  await mutation(admin, 'patch', path, { discountPedidosYa: false, label: 'Delivery method' });
  const legacy = await mutation(
    cashier,
    'post',
    '/cash/sales',
    { ...input, idempotencyKey: randomUUID(), description: 'Pedidos Ya: legacy client' },
    cashierCsrf,
  );
  assert.equal(legacy.body.salesChannel, 'PEDIDOS_YA');
  assert.equal(legacy.body.totalCents, 12345);
  await mutation(admin, 'delete', path, {});
});

test('admin edits only open shift expenses with revision checks and recalculated balance', async () => {
  const app = createApp(config);
  const admin = request.agent(app);
  const adminLogin = await admin
    .post('/api/auth/login')
    .set('Origin', origin)
    .send({ email: 'admin@test.com', password: 'Test-password-123456' });
  const mutation = (agent, method, path, body, token = adminLogin.body.csrfToken) =>
    agent[method](`/api${path}`).set('Origin', origin).set('X-CSRF-Token', token).send(body);

  await CashSession.updateMany({ status: 'OPEN' }, { $set: { status: 'CLOSED' } });
  await mutation(admin, 'post', '/cash/open', { openingCents: 10000 });
  const created = await mutation(admin, 'post', '/cash/expenses', {
    idempotencyKey: randomUUID(),
    amountCents: 1000,
    description: 'Pago proveedor',
    category: 'SUPPLIER',
    paymentMethod: 'CASH',
  });
  assert.equal(created.status, 201);
  const path = '/cash/expenses/' + created.body._id;
  const input = {
    revision: 0,
    amountCents: 2000,
    description: 'Pago corregido',
    category: 'SUPPLIER',
    paymentMethod: 'CARD',
  };
  const counter = request.agent(app);
  const login = await mutation(
    counter,
    'post',
    '/auth/login',
    { email: 'second@test.com', password: 'Test-password-123456' },
    '',
  );
  assert.equal((await mutation(counter, 'patch', path, input, login.body.csrfToken)).status, 403);
  assert.equal((await mutation(admin, 'patch', path, { ...input, amountCents: 0 })).status, 400);
  assert.equal((await mutation(admin, 'patch', path, input)).status, 200);
  assert.equal((await mutation(admin, 'patch', path, input)).status, 409);
  const current = (await admin.get('/api/cash/current')).body;
  assert.equal(current.summary.expectedCents, 10000);
  assert.equal(current.summary.expenseTotalCents, 2000);
  const audit = await Audit.findOne({ action: 'EXPENSE_UPDATED', targetId: created.body._id });
  assert.equal(audit.details.before.amountCents, 1000);
  assert.equal(audit.details.after.amountCents, 2000);
  await mutation(admin, 'post', '/cash/close', { countedCents: 10000, note: '' });
  assert.equal((await mutation(admin, 'patch', path, { ...input, revision: 1 })).status, 409);
  await mutation(admin, 'post', '/cash/open', { openingCents: 0 });
  const next = (await counter.get('/api/cash/current')).body;
  assert.deepEqual(next.expenses, []);
  assert.deepEqual(next.sales, []);
  await mutation(admin, 'post', '/cash/close', { countedCents: 0, note: '' });
});

test('web visibility is independent from availability for in-store sales', async () => {
  const app = createApp(config);
  const admin = request.agent(app);
  const login = await admin
    .post('/api/auth/login')
    .set('Origin', origin)
    .send({ email: 'admin@test.com', password: 'Test-password-123456' });
  const mutate = (method, path, body) =>
    admin[method]('/api' + path)
      .set('Origin', origin)
      .set('X-CSRF-Token', login.body.csrfToken)
      .send(body);
  const input = {
    name: 'Solo mostrador',
    description: '',
    category: 'Panes',
    unit: 'unidad',
    priceCents: 1234,
    active: true,
    webVisible: false,
    featured: false,
  };
  const created = await mutate('post', '/products', input);
  assert.equal(created.status, 201);
  const productId = created.body._id;
  const publicIds = async () =>
    (await request(app).get('/api/public/catalog')).body.products.map((p) => p._id);
  assert.ok(!(await publicIds()).includes(productId));
  assert.ok((await admin.get('/api/products')).body.some((p) => p._id === productId && p.active));
  const order = {
    customerName: 'Cliente prueba',
    phone: '1123456789',
    note: '',
    items: [{ productId, quantity: 1 }],
  };
  assert.equal((await mutate('post', '/public/orders', order)).status, 409);
  await mutate('post', '/cash/open', { openingCents: 0 });
  const sale = await mutate('post', '/cash/sales', {
    idempotencyKey: randomUUID(),
    items: order.items,
    paymentMethod: 'CASH',
  });
  assert.equal(sale.status, 201);
  assert.equal(sale.body.totalCents, 1234);
  assert.equal(
    (await mutate('patch', '/products/' + productId + '/status', { webVisible: true })).status,
    200,
  );
  assert.ok((await publicIds()).includes(productId));
  assert.equal((await mutate('post', '/public/orders', order)).status, 201);
  await mutate('patch', '/products/' + productId + '/status', { active: false });
  assert.ok(!(await publicIds()).includes(productId));
  assert.equal(
    (
      await mutate('post', '/cash/sales', {
        idempotencyKey: randomUUID(),
        items: order.items,
        paymentMethod: 'CASH',
      })
    ).status,
    409,
  );
  await mutate('post', '/cash/close', { countedCents: 1234, note: '' });
});
