import { money, type Product } from '@9julio/ui';

export function printPriceList(products: Product[], filters: string, businessName: string) {
  const popup = window.open('', '_blank', 'width=960,height=760');
  if (!popup) throw new Error('Permití las ventanas emergentes para imprimir el listado.');
  const doc = popup.document;
  doc.title = `Productos y precios · ${businessName}`;
  doc.documentElement.lang = 'es-AR';
  const style = doc.createElement('style');
  style.textContent = `
    @page { size: A4 portrait; margin: 15mm; }
    * { box-sizing: border-box; }
    body { margin: 24px auto; max-width: 180mm; color: #222; font: 11pt/1.4 Arial, sans-serif; }
    header { border-bottom: 2px solid #8b013f; padding-bottom: 14px; margin-bottom: 18px; }
    h1 { font-size: 23pt; margin: 6px 0; }
    h2 { font-size: 12pt; color: #8b013f; margin: 0; }
    p { margin: 5px 0; overflow-wrap: anywhere; }
    .meta { font-size: 9pt; color: #555; }
    table { width: 100%; border-collapse: collapse; table-layout: fixed; }
    th, td { text-align: left; padding: 9px 6px; border-bottom: 1px solid #ccc; overflow-wrap: anywhere; }
    th { font-size: 9pt; border-bottom: 2px solid #555; }
    th:first-child { width: 34%; }
    th:nth-child(2) { width: 22%; }
    th:nth-child(3) { width: 13%; }
    th:nth-child(4) { width: 17%; }
    td:nth-child(4), th:nth-child(4) { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
    td:nth-child(4) { font-weight: bold; }
    thead { display: table-header-group; }
    tr { break-inside: avoid; }
    footer { margin-top: 18px; font-size: 9pt; color: #555; }
    button { padding: 10px 18px; margin-bottom: 20px; cursor: pointer; }
    @media print { body { margin: 0; max-width: none; } button { display: none; } }
  `;
  doc.head.append(style);
  const append = (parent: HTMLElement, tag: string, value = '', className = '') => {
    const element = doc.createElement(tag);
    element.textContent = value;
    element.className = className;
    parent.append(element);
    return element;
  };
  const button = append(doc.body, 'button', 'Imprimir listado');
  button.onclick = () => popup.print();
  const header = append(doc.body, 'header');
  append(header, 'h2', businessName);
  append(header, 'h1', 'Productos y precios');
  append(
    header,
    'p',
    `Emitido el ${new Date().toLocaleString('es-AR')} · Precios en pesos argentinos (ARS)`,
    'meta',
  );
  append(header, 'p', filters, 'meta');
  const table = append(doc.body, 'table');
  const head = append(append(table, 'thead'), 'tr');
  for (const title of ['Producto', 'Categoría', 'Unidad de venta', 'Precio (ARS)', 'Estado'])
    append(head, 'th', title);
  const body = append(table, 'tbody');
  for (const product of products) {
    const row = append(body, 'tr');
    for (const value of [
      product.name,
      product.category,
      product.unit,
      money(product.priceCents),
      product.active ? 'Activo' : 'Inactivo',
    ])
      append(row, 'td', value);
  }
  append(
    doc.body,
    'footer',
    `${products.length} ${products.length === 1 ? 'producto' : 'productos'} · Precio por unidad de venta indicada.`,
  );
  popup.focus();
  popup.print();
}
