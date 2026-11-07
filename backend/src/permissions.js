// CAJERO remains readable during migration; all outward contracts use MOSTRADOR.
export const sectors = ['COCINA', 'CUADRA', 'PASTELERIA', 'SANDWICHERIA'];
export const roles = ['ADMIN', 'MOSTRADOR', ...sectors];
export const normalizeRole = (role) => (role === 'CAJERO' ? 'MOSTRADOR' : role);
export function cashView(user, cash) {
  if (!cash || user.role === 'ADMIN') return cash;
  return {
    _id: cash._id,
    status: cash.status,
    businessDate: cash.businessDate,
    openedAt: cash.openedAt,
    closedAt: cash.closedAt,
  };
}
export function pendingTodayFilter(timezone, now = new Date()) {
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
  return {
    status: { $in: ['PENDING', 'CONFIRMED', 'READY'] },
    $expr: {
      $eq: [{ $dateToString: { date: '$createdAt', format: '%Y-%m-%d', timezone } }, today],
    },
  };
}
