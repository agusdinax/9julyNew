import { useState } from 'react';
import { Button, Chip } from '@mui/material';
import { useResource, ResourceState, Empty, money, dateTime, type Cash } from '@9julio/ui';
export default function CashHistory({ from, to }: { from: string; to: string }) {
  const history = useResource<Cash[]>('/cash/history');
  const [all, setAll] = useState(false);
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
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!history.loading && !history.error && !rows.length && (
        <Empty>No hay cierres en este período dentro de las últimas 60 cajas.</Empty>
      )}
    </section>
  );
}
