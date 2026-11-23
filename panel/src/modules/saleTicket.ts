import { dateTime, money, type Sale, type StoreSettings } from '@9julio/ui';
import { paymentLabel as displayPaymentLabel } from './paymentLabel';

export function printSaleTicket(sale: Sale, business: StoreSettings, paymentLabel: string) {
  const popup = window.open('', '_blank', 'width=420,height=700');
  if (!popup) throw new Error('Permití las ventanas emergentes para imprimir el ticket.');
  const doc = popup.document;
  doc.title = `Ticket no fiscal · ${sale._id}`;
  doc.documentElement.lang = 'es-AR';
  const style = doc.createElement('style');
  style.textContent = `
    @page { margin: 3mm; }
    * { box-sizing: border-box; }
    body { margin: 0 auto; padding: 2mm; max-width: 72mm; color: #000;
      background: #fff; font: 12px/1.4 Arial, sans-serif; overflow-wrap: anywhere; }
    header, footer { text-align: center; }
    h1 { font-size: 18px; margin: 4px 0; }
    p { margin: 4px 0; white-space: pre-wrap; }
    section, footer { border-top: 1px dashed #000; margin-top: 10px; padding-top: 10px; }
    article { margin-bottom: 10px; break-inside: avoid; }
    .total { font-size: 16px; font-weight: bold; }
    button { margin: 12px 0; padding: 8px; }
    @media print { button { display: none; } }
  `;
  doc.head.append(style);
  const append = (parent: HTMLElement, tag: string, value: string) => {
    const element = doc.createElement(tag);
    element.textContent = value;
    parent.append(element);
    return element;
  };
  const button = append(doc.body, 'button', 'Imprimir ticket');
  button.onclick = () => popup.print();
  const header = append(doc.body, 'header', '');
  append(header, 'h1', business.businessName);
  for (const value of [
    business.tagline,
    business.address,
    business.phone && `Tel.: ${business.phone}`,
  ]) {
    if (value) append(header, 'p', value);
  }
  append(header, 'p', 'TICKET NO FISCAL');
  const info = append(doc.body, 'section', '');
  append(info, 'p', `Venta: ${sale._id}`);
  append(info, 'p', `Fecha: ${dateTime(sale.createdAt)}`);
  if (sale.salesChannel === 'PEDIDOS_YA') append(info, 'p', 'Canal: Pedidos Ya');
  const items = append(doc.body, 'section', '');
  for (const item of sale.items) {
    const line = append(items, 'article', '');
    append(line, 'strong', item.name);
    append(
      line,
      'p',
      `${item.quantity.toLocaleString('es-AR', { maximumFractionDigits: 3 })} ${item.unit} × ${money(item.priceCents)}`,
    );
    append(line, 'p', `Subtotal: ${money(item.totalCents)}`);
  }
  if (sale.description) append(doc.body, 'p', `Observación: ${sale.description}`);
  const totals = append(doc.body, 'section', '');
  if (sale.discountPercent) {
    append(totals, 'p', `Subtotal: ${money(sale.subtotalCents || 0)}`);
    append(totals, 'p', `Descuento ${sale.discountPercent}%: −${money(sale.discountCents || 0)}`);
  }
  append(totals, 'p', `TOTAL: ${money(sale.totalCents)}`).className = 'total';
  append(totals, 'p', 'Moneda: pesos argentinos (ARS)');
  append(totals, 'p', `Medio de pago: ${displayPaymentLabel(sale.paymentMethod, paymentLabel)}`);
  const footer = append(doc.body, 'footer', '');
  append(footer, 'p', 'Comprobante no válido como factura.');
  append(footer, 'p', '¡Gracias por tu compra!');
  popup.focus();
  popup.print();
}
