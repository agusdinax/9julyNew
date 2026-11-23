import { money, type CashReceipt } from '@9julio/ui';
import { paymentLabel } from './paymentLabel';

export function printCashTicket(
  receipt: CashReceipt,
  businessName: string,
  labels: Record<string, string>,
  target?: Window | null,
) {
  const popup =
    target && !target.closed ? target : window.open('', '_blank', 'width=380,height=700');
  if (!popup) throw new Error('Permití las ventanas emergentes y volvé a imprimir.');
  const doc = popup.document;
  doc.title = `Cierre de caja · ${receipt.businessDate}`;
  doc.documentElement.lang = 'es-AR';
  doc.body.replaceChildren();
  const style = doc.createElement('style');
  style.textContent = `
    @page { margin: 0; }
    * { box-sizing: border-box; }
    body { width: 58mm; margin: 0; padding: 3mm; font: 11px/1.4 Arial, sans-serif;
      color: #000; background: #fff; overflow-wrap: anywhere; }
    h1 { font-size: 15px; text-align: center; }
    h2 { font-size: 12px; margin: 8px 0 4px; border-top: 1px dashed; padding-top: 7px; }
    p { margin: 4px 0; white-space: pre-wrap; }
    .total { font-size: 14px; font-weight: bold; }
    @media print { button { display: none; } }
  `;
  doc.head.append(style);
  const add = (tag: string, text: string) => {
    const node = doc.createElement(tag);
    node.textContent = text;
    doc.body.append(node);
    return node;
  };
  add('button', 'Imprimir').onclick = () => popup.print();
  add('h1', businessName);
  add('h1', 'CIERRE DE CAJA');
  add('p', `Día: ${receipt.businessDate.split('-').reverse().join('/')}`);
  const date = (value: string) =>
    new Date(value).toLocaleString('es-AR', { timeZone: receipt.timezone });
  add('p', `Apertura: ${date(receipt.openedAt)}`);
  add('p', `Cierre: ${date(receipt.closedAt)}`);
  add('p', `Responsable: ${receipt.operator}`);
  add('p', `Caja: ${receipt.cashId}`);
  add('h2', 'Resumen del día / turno');
  add('p', `TOTAL VENDIDO: ${money(receipt.salesTotalCents)}`).className = 'total';
  add('p', `N.º de ventas: ${receipt.salesCount}`);
  for (const [method, total] of Object.entries(receipt.payments))
    add('p', `${paymentLabel(method, labels[method])}: ${money(total)}`);
  add('h2', 'Producto más vendido por unidad de medida');
  if (!receipt.topProducts.length) add('p', 'Sin ventas de productos registrados.');
  for (const p of receipt.topProducts)
    add(
      'p',
      `${p.name}: ${p.quantity.toLocaleString('es-AR', { maximumFractionDigits: 3 })} ${p.unit}`,
    );
  add('h2', 'Arqueo de efectivo');
  for (const [label, amount] of [
    ['Fondo inicial', receipt.openingCents],
    ['Ventas en efectivo', receipt.payments.CASH || 0],
    ['Gastos en efectivo', receipt.cashExpenseCents],
    ['Efectivo esperado', receipt.expectedCents],
    ['Efectivo contado', receipt.countedCents],
    ['Diferencia', receipt.differenceCents],
  ] as const)
    add('p', `${label}: ${money(amount)}`);
  add('h2', `Gastos: ${money(receipt.expenseTotalCents)}`);
  if (!receipt.expenses.length) add('p', 'Sin gastos.');
  for (const e of receipt.expenses)
    add(
      'p',
      `${e.description} · ${paymentLabel(e.paymentMethod, labels[e.paymentMethod])}: ${money(e.amountCents)}`,
    );
  if (receipt.note) {
    add('h2', 'Observaciones');
    add('p', receipt.note);
  }
  add('h2', 'Comprobante interno no fiscal');
  add('p', 'Importes en pesos argentinos (ARS).');
  popup.focus();
  popup.print();
}
