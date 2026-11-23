import { dateTime, money, type Sale } from '@9julio/ui';
import { PaymentPill, type PaymentMethod } from './PaymentMethods';

export default function SaleDetailCells({
  sale,
  methods,
}: {
  sale: Sale;
  methods: PaymentMethod[];
}) {
  return (
    <>
      <td>{dateTime(sale.createdAt)}</td>
      <td>
        {sale.items.length ? (
          <details className="sale-products-summary">
            <summary>
              {sale.items.length === 1
                ? sale.items[0].name
                : `${sale.items.length} productos · ${sale.items[0].name}`}
            </summary>
            <ul>
              {sale.items.map((item, index) => (
                <li key={`${item.productId}-${index}`}>
                  {item.quantity.toLocaleString('es-AR')} {item.unit} × {item.name}
                </li>
              ))}
            </ul>
          </details>
        ) : (
          'Venta manual'
        )}
      </td>
      <td className="expense-description">
        {sale.salesChannel === 'PEDIDOS_YA' && (
          <small style={{ display: 'block' }}>Pedidos Ya</small>
        )}
        {sale.description || '—'}
      </td>
      <td>
        <PaymentPill code={sale.paymentMethod} methods={methods} />
      </td>
      <td className="price">
        {money(sale.totalCents)}
        {!!sale.discountPercent && (
          <small style={{ display: 'block' }}>
            Descuento {sale.discountPercent}%: −{money(sale.discountCents || 0)}
          </small>
        )}
      </td>
    </>
  );
}
