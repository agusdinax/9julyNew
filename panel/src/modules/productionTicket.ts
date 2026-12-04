import { dateTime } from '@9julio/ui';

export type TicketOrder = {
  _id: string;
  product: string;
  description: string;
  quantity: number;
  unit?: 'unidad' | 'docena' | 'kg';
  customerName: string;
  status: string;
  scheduledDate?: string | null;
  createdAt?: string;
};

export const ticketStatus: Record<string, string> = {
  PENDING: 'Pendiente',
  CONFIRMED: 'Aceptado',
  READY: 'Listo',
  COMPLETED: 'Finalizado',
  CANCELLED: 'Retirado de la lista',
};

export function printProductionOrderTicket(sector: string, order: TicketOrder) {
  const date = order.scheduledDate
    ? `Fecha programada: ${order.scheduledDate.split('-').reverse().join('/')}`
    : 'Sin fecha programada';
  printProductionTicket(sector, date, [order], true);
}

export function printProductionTicket(
  sector: string,
  date: string,
  orders: TicketOrder[],
  individual = false,
) {
  const popup = window.open('', '_blank', 'width=420,height=700');
  if (!popup) throw new Error('Permití las ventanas emergentes para imprimir.');
  const doc = popup.document;
  doc.title = `${individual ? 'Pedido' : 'Pedidos'} · ${sector} · ${date}`;
  doc.documentElement.lang = 'es';
  const style = doc.createElement('style');
  style.textContent = `
    @page { margin: 3mm; }
    * { box-sizing: border-box; }
    body { margin: 0 auto; padding: 3mm; max-width: 74mm; color: #000;
      background: #fff; font: 12px/1.4 Arial, sans-serif; overflow-wrap: anywhere; }
    h1 { font-size: 18px; margin: 0 0 4px; }
    h2 { font-size: 15px; margin: 0 0 4px; }
    p { margin: 4px 0; white-space: pre-wrap; }
    article { border-top: 1px dashed #000; padding: 10px 0; break-inside: avoid; }
    header { padding-bottom: 10px; }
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
  const button = append(doc.body, 'button', individual ? 'Imprimir pedido' : 'Imprimir listado');
  button.onclick = () => popup.print();
  const header = append(doc.body, 'header', '');
  append(header, 'h1', sector);
  append(header, 'p', individual ? date : `Pedidos del día · ${date}`);
  if (!individual) append(header, 'p', `${orders.length} pedidos activos`);
  for (const order of orders) {
    const article = append(doc.body, 'article', '');
    if (individual) {
      append(article, 'p', `Pedido Nº ${order._id}`);
      if (order.createdAt) append(article, 'p', `Creado: ${dateTime(order.createdAt)}`);
    }
    append(
      article,
      'h2',
      `${order.quantity.toLocaleString('es-AR')} ${order.unit || 'unidad'} × ${order.product}`,
    );
    append(article, 'p', ticketStatus[order.status] || order.status);
    if (order.customerName) append(article, 'p', `Cliente: ${order.customerName}`);
    if (order.description) append(article, 'p', order.description);
  }
  popup.focus();
  popup.print();
}
