import test from 'node:test';
import assert from 'node:assert/strict';
import { cashReceipt } from '../src/cash-receipt.js';

test('closing receipt aggregates all sales, excludes free amounts and preserves unit ties', () => {
  const item = (productId, quantity, unit = 'kg') => ({
    productId,
    name: productId,
    quantity,
    unit,
  });
  const sales = Array.from({ length: 1001 }, () => ({
    paymentMethod: 'CASH',
    totalCents: 100,
    items: [item('pan', 0.1)],
  }));
  sales.push({
    paymentMethod: 'CUSTOM',
    totalCents: 500,
    items: [
      item('torta', 100.1),
      item('factura', 12, 'unidad'),
      item('000000000000000000000001', 999),
    ],
  });
  const receipt = cashReceipt(
    { _id: 'caja', salesTotalCents: 100600 },
    sales,
    [{ description: 'Harina', paymentMethod: 'CASH', amountCents: 150 }],
    'Ana',
    'America/Argentina/Buenos_Aires',
  );
  assert.equal(receipt.salesCount, 1002);
  assert.deepEqual(receipt.payments, { CASH: 100100, CUSTOM: 500 });
  assert.deepEqual(receipt.topProducts, [
    { name: 'pan', quantity: 100.1, unit: 'kg' },
    { name: 'torta', quantity: 100.1, unit: 'kg' },
    { name: 'factura', quantity: 12, unit: 'unidad' },
  ]);
  assert.equal(receipt.expenses[0].amountCents, 150);
});

test('empty closing receipt has no top product or payments', () => {
  const receipt = cashReceipt({ _id: 'empty' }, [], [], 'Ana', 'UTC');
  assert.equal(receipt.salesCount, 0);
  assert.deepEqual(receipt.topProducts, []);
  assert.deepEqual(receipt.payments, {});
});
