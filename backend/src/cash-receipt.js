// Aggregate the complete transaction, never the paginated list shown at the register.
export function cashReceipt(cash, sales, expenses, operator, timezone) {
  const products = new Map();
  const payments = {};
  for (const sale of sales) {
    payments[sale.paymentMethod] = (payments[sale.paymentMethod] || 0) + sale.totalCents;
    for (const item of sale.items) {
      if (String(item.productId) === '000000000000000000000001') continue;
      const key = `${item.productId}:${item.unit}`;
      const product = products.get(key) || { name: item.name, unit: item.unit, quantity: 0 };
      product.quantity = Math.round((product.quantity + item.quantity) * 1000) / 1000;
      products.set(key, product);
    }
  }
  const maxima = new Map();
  for (const p of products.values())
    maxima.set(p.unit, Math.max(maxima.get(p.unit) || 0, p.quantity));
  return {
    cashId: String(cash._id),
    businessDate: cash.businessDate,
    openedAt: cash.openedAt,
    closedAt: cash.closedAt,
    operator,
    timezone,
    openingCents: cash.openingCents,
    countedCents: cash.countedCents,
    expectedCents: cash.expectedCents,
    differenceCents: cash.differenceCents,
    salesTotalCents: cash.salesTotalCents,
    salesCount: sales.length,
    expenseTotalCents: cash.expenseTotalCents,
    cashExpenseCents: cash.cashExpenseCents,
    note: cash.note,
    payments,
    topProducts: [...products.values()].filter((p) => p.quantity === maxima.get(p.unit)),
    expenses: expenses.map((e) => ({
      description: e.description,
      paymentMethod: e.paymentMethod,
      amountCents: e.amountCents,
    })),
  };
}
