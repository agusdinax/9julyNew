import { useTimedNotice } from './useTimedNotice';
import { PaymentPill, usePayments } from './PaymentMethods';
import { useState } from 'react';
import { Alert, Button, TextField, Tabs, Tab, IconButton } from '@mui/material';
import {
  PageTitle,
  money,
  dateTime,
  useResource,
  ResourceState,
  Empty,
  type Sale,
  type Expense,
} from '@9julio/ui';
import Refresh from '@mui/icons-material/Refresh';
import Add from '@mui/icons-material/Add';
import CashHistory from './CashHistory';
import SaleDetailCells from './SaleDetailCells';
import ExpenseDialog from './ExpenseDialog';
import { ExpenseCategoryPill, useExpenseCategories } from './ExpenseCategories';
type Group = { _id: string; amountCents: number; count: number };
type Report = {
  sales: {
    totals: Group[];
    days: Group[];
    methods: Group[];
    rows: Sale[];
    products: {
      _id: { productId: string; unit: string };
      name: string;
      quantity: number;
      amountCents: number;
    }[];
  };
  expenses: {
    totals: Group[];
    days: Group[];
    categories: Group[];
    methods: Group[];
    rows: Expense[];
  };
};
const today = () =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Argentina/Buenos_Aires',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
const number = (n: number) =>
  new Intl.NumberFormat('es-AR', { maximumFractionDigits: 3 }).format(n);
function Bars({ rows }: { rows: { label: string; value: number; color?: string }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <div className="report-bars">
      {rows.map((r, i) => (
        <div className="report-bar" key={i}>
          <div>
            <span>{r.label}</span>
            <strong>{money(r.value)}</strong>
          </div>
          <div className="bar-track">
            <div style={{ width: `${(r.value / max) * 100}%`, background: r.color || '#8B013F' }} />
          </div>
        </div>
      ))}
      {!rows.length && <Empty>Sin movimientos en este período.</Empty>}
    </div>
  );
}
function Pager({
  page,
  count,
  onChange,
}: {
  page: number;
  count: number;
  onChange: (n: number) => void;
}) {
  return (
    <div className="report-pagination">
      <Button disabled={page === 1} onClick={() => onChange(page - 1)}>
        Anterior
      </Button>
      <span>
        Página {page} de {Math.max(1, Math.ceil(count / 25))} · {count} registros
      </span>
      <Button disabled={page * 25 >= count} onClick={() => onChange(page + 1)}>
        Siguiente
      </Button>
    </div>
  );
}
export default function ReportsPage() {
  const methods = usePayments();
  const categories = useExpenseCategories();
  const expenseCategories = Object.fromEntries(
    (categories.data || []).map((c) => [c.code, c.label]),
  );
  const paymentLabels = Object.fromEntries((methods.data || []).map((m) => [m.code, m.label]));
  const [tab, setTab] = useState('overview');
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const [month, setMonth] = useState(today().slice(0, 7));
  const [range, setRange] = useState({ from: today(), to: today() });
  const [page, setPage] = useState(1);
  const [expensePage, setExpensePage] = useState(1);
  const [cashRevision, setCashRevision] = useState(0);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useTimedNotice<boolean>(false);
  const [unit, setUnit] = useState('kg');
  const resource = useResource<Report>(
    `/finance/reports?from=${range.from}&to=${range.to}&page=${page}&expensePage=${expensePage}`,
  );
  const data = resource.data;
  const sales = data?.sales.totals[0]?.amountCents || 0;
  const count = data?.sales.totals[0]?.count || 0;
  const expenses = data?.expenses.totals[0]?.amountCents || 0;
  function apply(a: string, b: string) {
    if (!a || !b || a > b || (Date.parse(b) - Date.parse(a)) / 86400000 > 365) {
      setError('Elegí un período válido de hasta 366 días.');
      return;
    }
    setError('');
    setFrom(a);
    setTo(b);
    setRange({ from: a, to: b });
    setPage(1);
    setExpensePage(1);
  }
  const days = Array.from(
    new Set([
      ...(data?.sales.days || []).map((d) => d._id),
      ...(data?.expenses.days || []).map((d) => d._id),
    ]),
  ).sort();
  const best = (data?.sales.products || [])
    .filter((p) => p._id.unit === unit)
    .sort((a, b) => b.quantity - a.quantity)
    .slice(0, 10);
  return (
    <div className="reports-page">
      <PageTitle
        eyebrow="LOS NÚMEROS DE TU NEGOCIO"
        title="Reportes y gastos"
        description="Consultá tus resultados y administrá los gastos del comercio."
        action={
          <div className="actions">
            <IconButton
              aria-label="Actualizar reportes"
              disabled={resource.loading}
              onClick={() => void resource.reload()}
            >
              <Refresh />
            </IconButton>
            <Button startIcon={<Add />} variant="contained" onClick={() => setOpen(true)}>
              Registrar gasto
            </Button>
          </div>
        }
      />
      <section className="surface report-filter-card">
        <div className="surface-heading">
          <h2>Período de consulta</h2>
          <span className="muted">Día, mes o fechas personalizadas</span>
        </div>
        <form
          className="report-filters"
          onSubmit={(e) => {
            e.preventDefault();
            apply(from, to);
          }}
        >
          <TextField
            type="date"
            label="Desde"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            InputLabelProps={{ shrink: true }}
            required
          />
          <TextField
            type="date"
            label="Hasta"
            value={to}
            onChange={(e) => setTo(e.target.value)}
            InputLabelProps={{ shrink: true }}
            required
          />
          <Button type="submit" variant="contained">
            Consultar período
          </Button>
          <Button onClick={() => apply(today(), today())}>Hoy</Button>
          <TextField
            type="month"
            label="Mes"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            InputLabelProps={{ shrink: true }}
          />
          <Button
            disabled={!month}
            onClick={() => {
              const [y, m] = month.split('-').map(Number);
              apply(month + '-01', month + '-' + new Date(y, m, 0).getDate());
            }}
          >
            Ver mes
          </Button>
        </form>
        <p className="muted">
          Período consultado: {range.from} al {range.to} · Fechas del comercio (Argentina).
        </p>
      </section>
      {error && <Alert severity="error">{error}</Alert>}
      {saved && (
        <Alert severity="success" onClose={() => setSaved(false)}>
          Gasto registrado. Se mostrará en el período correspondiente a su fecha.
        </Alert>
      )}
      <ResourceState loading={resource.loading} error={resource.error} retry={resource.reload} />
      <ResourceState
        loading={categories.loading}
        error={categories.error}
        retry={categories.reload}
      />
      <Tabs
        className="report-tabs"
        value={tab}
        onChange={(_, value) => setTab(value)}
        variant="scrollable"
        scrollButtons="auto"
        aria-label="Secciones de reportes"
      >
        <Tab value="overview" label="Resumen" />
        <Tab value="products" label="Productos" />
        <Tab value="sales" label="Ventas" />
        <Tab value="expenses" label="Gastos" />
        <Tab value="cash" label="Historial de cajas" />
      </Tabs>
      {tab === 'cash' && <CashHistory key={cashRevision} from={range.from} to={range.to} />}
      {data && (
        <>
          {tab === 'overview' && (
            <>
              <div className="report-metrics">
                {[
                  ['Ventas cobradas', money(sales)],
                  ['Gastos registrados', money(expenses)],
                  ['Ventas menos gastos', money(sales - expenses)],
                  [
                    `Ticket promedio · ${count} ventas`,
                    money(count ? Math.round(sales / count) : 0),
                  ],
                ].map(([label, value]) => (
                  <section className="stat-card" key={label}>
                    <small>{label}</small>
                    <h2>{value}</h2>
                  </section>
                ))}
              </div>
              <p className="muted">
                Ventas menos gastos no representa ganancia contable: considera únicamente los cobros
                y gastos registrados. Los fondos iniciales de caja y pedidos sin cobrar no son
                ventas.
              </p>
              <div className="report-grid">
                <section className="surface">
                  <h2>Evolución diaria</h2>
                  <p className="muted">
                    Bordó: ventas · Verde: gastos. Incluye días con movimientos.
                  </p>
                  <div className="report-chart-scroll">
                    <Bars
                      rows={days.flatMap((d) => [
                        {
                          label: d + ' · Ventas',
                          value: data.sales.days.find((x) => x._id === d)?.amountCents || 0,
                        },
                        {
                          label: d + ' · Gastos',
                          value: data.expenses.days.find((x) => x._id === d)?.amountCents || 0,
                          color: '#467567',
                        },
                      ])}
                    />
                  </div>
                </section>
                <section className="surface">
                  <h2>Gastos por categoría</h2>
                  <Bars
                    rows={data.expenses.categories.map((g) => ({
                      label: expenseCategories[g._id] || g._id,
                      value: g.amountCents,
                      color: '#467567',
                    }))}
                  />
                </section>
                <section className="surface">
                  <h2>Cobros por medio de pago</h2>
                  <Bars
                    rows={data.sales.methods.map((g) => ({
                      label: paymentLabels[g._id] || g._id,
                      value: g.amountCents,
                    }))}
                  />
                </section>
                <section className="surface">
                  <h2>Gastos por medio de pago</h2>
                  <Bars
                    rows={data.expenses.methods.map((g) => ({
                      label: paymentLabels[g._id] || g._id,
                      value: g.amountCents,
                      color: '#467567',
                    }))}
                  />
                </section>
              </div>
            </>
          )}
          {tab === 'products' && (
            <section className="surface">
              <h2>Productos más vendidos</h2>
              <div className="report-filters">
                {['kg', 'unidad', 'docena'].map((u) => (
                  <Button
                    key={u}
                    variant={unit === u ? 'contained' : 'outlined'}
                    onClick={() => setUnit(u)}
                  >
                    {u}
                  </Button>
                ))}
              </div>
              <p className="muted">Los 10 primeros por cantidad, comparados en la misma unidad.</p>
              <div className="report-bars">
                {best.map((p) => (
                  <div className="report-bar" key={p._id.productId}>
                    <div>
                      <span>{p.name}</span>
                      <strong>
                        {number(p.quantity)} {p._id.unit}
                      </strong>
                    </div>
                    <div className="bar-track">
                      <div
                        style={{
                          width: `${(p.quantity / Math.max(1, ...best.map((x) => x.quantity))) * 100}%`,
                        }}
                      />
                    </div>
                  </div>
                ))}
                {!best.length && <Empty>Sin productos vendidos en esta unidad.</Empty>}
              </div>
              <h3>Detalle de todos los productos vendidos</h3>
              <p className="muted">
                Los importes por producto corresponden al subtotal antes de descuentos por medio de
                pago.
              </p>
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Producto</th>
                      <th>Cantidad</th>
                      <th>Ventas</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.sales.products.map((p) => (
                      <tr key={p._id.productId + p._id.unit}>
                        <td>{p.name}</td>
                        <td>
                          {number(p.quantity)} {p._id.unit}
                        </td>
                        <td>{money(p.amountCents)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
          {tab === 'sales' && (
            <section className="surface report-table-card">
              <h2>Ventas del período</h2>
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
                    {data.sales.rows.map((s) => (
                      <tr key={s._id}>
                        <SaleDetailCells sale={s} methods={methods.data || []} />
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {!count && <Empty>No hay ventas en este período.</Empty>}
              <Pager page={page} count={count} onChange={setPage} />
            </section>
          )}
          {tab === 'expenses' && (
            <section className="surface report-table-card">
              <h2>Gastos del período</h2>
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Fecha del gasto</th>
                      <th>Tipo</th>
                      <th>Descripción</th>
                      <th>Origen</th>
                      <th>Medio</th>
                      <th>Monto</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.expenses.rows.map((e) => (
                      <tr key={e._id}>
                        <td>{e.reportDate}</td>
                        <td>
                          <ExpenseCategoryPill
                            code={e.category}
                            categories={categories.data || []}
                          />
                        </td>
                        <td>{e.description}</td>
                        <td>{e.cashSessionId ? 'Caja' : 'Administración'}</td>
                        <td>
                          <PaymentPill code={e.paymentMethod} methods={methods.data || []} />
                        </td>
                        <td>{money(e.amountCents)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {!data.expenses.totals[0]?.count && <Empty>No hay gastos en este período.</Empty>}
              <Pager
                page={expensePage}
                count={data.expenses.totals[0]?.count || 0}
                onChange={setExpensePage}
              />
            </section>
          )}
        </>
      )}
      {open && (
        <ExpenseDialog
          business
          onClose={() => setOpen(false)}
          onSaved={() => {
            setCashRevision((revision) => revision + 1);
            setSaved(true);
            void resource.reload();
          }}
        />
      )}
    </div>
  );
}
