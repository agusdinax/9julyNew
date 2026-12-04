import { roleLabels, type User } from '@9julio/ui';

export type SupplierTicketOrder = {
  _id: string;
  supplier: string;
  product: string;
  quantity: number;
  unit: string;
  sector: User['role'];
  priority: number;
  description: string;
};

export function supplierGroups(orders: SupplierTicketOrder[]) {
  const groups = new Map<string, SupplierTicketOrder[]>();
  for (const order of orders) {
    const name = order.supplier.trim() || 'Proveedor a definir';
    groups.set(name, [...(groups.get(name) || []), order]);
  }
  return [...groups.entries()].sort(([a], [b]) => a.localeCompare(b, 'es'));
}

export function printSupplierTicket(orders: SupplierTicketOrder[], date: string, sector: string) {
  const popup = window.open('', '_blank', 'width=420,height=700');
  if (!popup) throw new Error('Permití las ventanas emergentes para imprimir el ticket.');
  const doc = popup.document;
  doc.documentElement.lang = 'es';
  doc.title = `Compras a realizar · ${date}`;
  const style = doc.createElement('style');
  style.textContent = `
    @page { margin: 3mm; }
    * { box-sizing: border-box; }
    body { max-width: 74mm; margin: 0 auto; padding: 3mm; color: #000;
      background: #fff; font: 12px/1.45 Arial, sans-serif; overflow-wrap: anywhere; }
    h1 { font-size: 18px; margin: 0 0 6px; }
    h2 { font-size: 15px; border-bottom: 1px solid; padding-bottom: 4px; }
    h3 { font-size: 14px; margin: 0; }
    p { margin: 4px 0; white-space: pre-wrap; }
    article { border-bottom: 1px dashed; padding: 10px 0; break-inside: avoid; }
    h2 { break-after: avoid; }
    footer { margin-top: 14px; }
    button { margin-bottom: 14px; padding: 8px; }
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
  append(doc.body, 'h1', 'Panadería 9 de Julio');
  append(doc.body, 'p', `COMPRAS A REALIZAR · ${date}`);
  append(doc.body, 'p', sector);
  append(doc.body, 'p', `${orders.length} solicitudes pendientes de pedir`);
  for (const [supplier, items] of supplierGroups(orders)) {
    append(doc.body, 'h2', supplier);
    for (const order of items) {
      const article = append(doc.body, 'article', '');
      append(
        article,
        'h3',
        `□ ${order.quantity.toLocaleString('es-AR')} ${order.unit} · ${order.product}`,
      );
      append(
        article,
        'p',
        `${roleLabels[order.sector] || order.sector} · ${['Normal', 'Necesario', 'URGENTE'][order.priority]}`,
      );
      if (order.description) append(article, 'p', order.description);
    }
  }
  append(
    doc.body,
    'footer',
    'Incluye pendientes de días anteriores.\nImprimir no cambia el estado de los pedidos.',
  );
  popup.focus();
  popup.print();
}
