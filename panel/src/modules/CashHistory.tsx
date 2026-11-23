import { useState } from 'react';
import {
  Alert,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
} from '@mui/material';
import {
  useResource,
  ResourceState,
  Empty,
  money,
  dateTime,
  type Cash,
  type Expense,
  type Sale,
  type StoreSettings,
} from '@9julio/ui';
import { ExpenseCategoryPill, useExpenseCategories } from './ExpenseCategories';
import { PaymentPill, usePayments } from './PaymentMethods';
import SaleDetailCells from './SaleDetailCells';
import { printCashTicket } from './cashTicket';

function CashDetail({ cash, onClose }: { cash: Cash; onClose: () => void }) {
  const settings = useResource<{ settings: StoreSettings }>('/public/catalog');
  const [printError, setPrintError] = useState('');
  const detail = useResource<{ expenses: Expense[]; sales: Sale[] }>(`/cash/history/${cash._id}`);
  const categories = useExpenseCategories();
  const methods = usePayments();
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="md" aria-labelledby="cash-detail-title">
      <DialogTitle id="cash-detail-title">Detalle de caja · {cash.businessDate}</DialogTitle>
      <DialogContent>
        {printError && <Alert severity="warning">{printError}</Alert>}
        <p>
          Apertura {dateTime(cash.openedAt)} · Cierre {dateTime(cash.closedAt)}
        </p>
        <ResourceState loading={detail.loading} error={detail.error} retry={detail.reload} />
        {detail.data && (
          <>
            <h3>Gastos de caja · {money(cash.expenseTotalCents || 0)}</h3>
            {detail.data.expenses.length ? (
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Fecha</th>
                      <th>Categoría</th>
                      <th>Descripción</th>
                      <th>Medio</th>
                      <th>Importe</th>
                    </tr>
                  </thead>
                  <tbody>
                    {detail.data.expenses.map((e) => (
                      <tr key={e._id}>
                        <td>{dateTime(e.createdAt)}</td>
                        <td>
                          <ExpenseCategoryPill
                            code={e.category}
                            categories={categories.data || []}
                          />
                        </td>
                        <td>{e.description}</td>
                        <td>
                          <PaymentPill code={e.paymentMethod} methods={methods.data || []} />
                        </td>
                        <td>{money(e.amountCents)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <Empty>Sin gastos registrados en esta caja.</Empty>
            )}
            <h3>Ventas de esta caja · {money(cash.salesTotalCents)}</h3>
            {detail.data.sales.length ? (
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Fecha</th>
                      <th>Productos</th>
                      <th>Descripción</th>
                      <th>Medio de pago</th>
                      <th>Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {detail.data.sales.map((sale) => (
                      <tr key={sale._id}>
                        <SaleDetailCells sale={sale} methods={methods.data || []} />
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <Empty>Sin ventas registradas en esta caja.</Empty>
            )}
          </>
        )}
      </DialogContent>
      <DialogActions>
        {cash.closingReceipt && (
          <Button
            onClick={() => {
              setPrintError('');
              try {
                printCashTicket(
                  cash.closingReceipt!,
                  settings.data?.settings.businessName || 'Panadería 9 de Julio',
                  Object.fromEntries((methods.data || []).map((m) => [m.code, m.label])),
                );
              } catch (e) {
                setPrintError((e as Error).message);
              }
            }}
          >
            Imprimir cierre
          </Button>
        )}
        <Button onClick={onClose}>Cerrar</Button>
      </DialogActions>
    </Dialog>
  );
}
export default function CashHistory({ from, to }: { from: string; to: string }) {
  const history = useResource<Cash[]>('/cash/history');
  const [all, setAll] = useState(false);
  const [selected, setSelected] = useState<Cash | null>(null);
  const rows = (history.data || []).filter(
    (c) => all || (c.businessDate >= from && c.businessDate <= to),
  );
  return (
    <section className="surface report-table-card">
      <div className="surface-heading">
        <div>
          <h2>Historial de cajas</h2>
          <span className="muted">Últimas 60 cajas cerradas · filtro por fecha de jornada</span>
        </div>
        <div className="actions">
          <Button onClick={() => setAll(!all)}>{all ? 'Aplicar período' : 'Ver últimas 60'}</Button>
          <Button onClick={() => void history.reload()}>Actualizar</Button>
        </div>
      </div>
      <p className="muted">
        {all
          ? 'Mostrando las últimas cajas cerradas, sin filtro de período.'
          : `Jornadas del ${from} al ${to}.`}{' '}
        Los importes corresponden al arqueo de cada turno.
      </p>
      <ResourceState loading={history.loading} error={history.error} retry={history.reload} />
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              <th>Jornada / cierre</th>
              <th>Fondo inicial</th>
              <th>Ventas</th>
              <th>Gastos de caja</th>
              <th>Efectivo esperado</th>
              <th>Efectivo contado</th>
              <th>Diferencia</th>
              <th>Observaciones</th>
              <th>Movimientos</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((c) => (
              <tr key={c._id}>
                <td>
                  <strong>{c.businessDate}</strong>
                  <br />
                  <small className="muted">{dateTime(c.closedAt)}</small>
                </td>
                <td>{money(c.openingCents)}</td>
                <td>{money(c.salesTotalCents)}</td>
                <td>{money(c.expenseTotalCents || 0)}</td>
                <td>{money(c.expectedCents)}</td>
                <td>{money(c.countedCents)}</td>
                <td>
                  <Chip
                    size="small"
                    color={c.differenceCents === 0 ? 'success' : 'warning'}
                    variant="outlined"
                    label={money(c.differenceCents)}
                  />
                </td>
                <td>{c.note || '—'}</td>
                <td>
                  <Button onClick={() => setSelected(c)}>Ver detalle</Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!history.loading && !history.error && !rows.length && (
        <Empty>No hay cierres en este período dentro de las últimas 60 cajas.</Empty>
      )}
      {selected && (
        <CashDetail key={selected._id} cash={selected} onClose={() => setSelected(null)} />
      )}
    </section>
  );
}
