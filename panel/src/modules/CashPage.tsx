import { useRef, useState } from 'react';
import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  MenuItem,
  TextField,
} from '@mui/material';
import Add from '@mui/icons-material/Add';
import Close from '@mui/icons-material/Close';
import LockOutlined from '@mui/icons-material/LockOutlined';
import Refresh from '@mui/icons-material/Refresh';
import {
  api,
  dateTime,
  Empty,
  money,
  PageTitle,
  ResourceState,
  toCents,
  useResource,
  type Cash,
  type CashState,
  type Sale,
  type Product,
  type User,
} from '@9julio/ui';
import ExpenseDialog from './ExpenseDialog';
import ExpenseHistory from './ExpenseHistory';
import QuantityPicker from './QuantityPicker';
import SaleEditor from './SaleEditor';
const payments: Record<string, string> = {
  CASH: 'Efectivo',
  CARD: 'Tarjeta',
  TRANSFER: 'Transferencia',
};
export default function CashPage({ user }: { user: User }) {
  const cash = useResource<CashState>('/cash/current');
  const admin = user.role === 'ADMIN';
  const [description, setDescription] = useState('');
  const [editing, setEditing] = useState<Sale | null>(null);
  const [expenseOpen, setExpenseOpen] = useState(false);
  const [expenseVersion, setExpenseVersion] = useState(0);
  const products = useResource<Product[]>('/products');
  const [modal, setModal] = useState<'open' | 'close' | null>(null);
  const [cart, setCart] = useState<Record<string, number>>({});
  const [payment, setPayment] = useState('CASH');
  const [received, setReceived] = useState('');
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const key = useRef<string>(crypto.randomUUID());
  const session = cash.data?.session;
  const canOperate = !!session;
  const available = products.data?.filter((p) => p.active) || [];
  const selected = available.filter((p) => cart[p._id]);
  const total = selected.reduce((n, p) => n + Math.round(p.priceCents * cart[p._id]), 0);
  const validReceived = /^\d+(?:[.,]\d{1,2})?$/.test(received.trim());
  const receivedCents = validReceived ? toCents(received.trim()) : 0;
  const cashReady = validReceived && Number.isSafeInteger(receivedCents) && receivedCents >= total;
  function changeCart(id: string, quantity: number) {
    setCart((c) => ({ ...c, [id]: quantity }));
    key.current = crypto.randomUUID();
  }
  async function reload() {
    await cash.reload();
    setExpenseVersion((v) => v + 1);
  }
  async function submitSession(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    try {
      if (modal === 'open') {
        await api('/cash/open', {
          method: 'POST',
          body: { openingCents: toCents(String(data.get('amount'))) },
        });
        setMessage('Caja abierta. Ya podés registrar ventas.');
      } else {
        const c = await api<Partial<Cash>>('/cash/close', {
          method: 'POST',
          body: { countedCents: toCents(String(data.get('amount'))), note: data.get('note') },
        });
        setMessage(
          admin
            ? 'Caja cerrada. Diferencia de arqueo: ' + money(c.differenceCents ?? 0) + '.'
            : 'Caja cerrada correctamente.',
        );
        setCart({});
        setReceived('');
      }
      setModal(null);
      await reload();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function sell() {
    if (payment === 'CASH' && !cashReady) {
      setError('Ingresá un efectivo recibido suficiente para cubrir la venta.');
      return;
    }
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const sale = await api<Sale>('/cash/sales', {
        method: 'POST',
        body: {
          idempotencyKey: key.current,
          items: selected.map((p) => ({ productId: p._id, quantity: cart[p._id] })),
          paymentMethod: payment,
          description,
        },
      });
      setCart({});
      key.current = crypto.randomUUID();
      setDescription('');
      setReceived('');
      setMessage(
        payment === 'CASH'
          ? receivedCents >= sale.totalCents
            ? `Venta registrada por ${money(sale.totalCents)}. Recibido: ${money(receivedCents)}. Vuelto a entregar: ${money(receivedCents - sale.totalCents)}.`
            : `Venta registrada por ${money(sale.totalCents)}. El precio cambió: falta cobrar ${money(sale.totalCents - receivedCents)}.`
          : 'Venta registrada correctamente.',
      );
      await cash.reload();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <PageTitle
        eyebrow="MOSTRADOR"
        title="Caja del día"
        description={
          session
            ? `Jornada ${session.businessDate} · Abierta ${dateTime(session.openedAt)}`
            : 'Abrí una caja para comenzar a registrar ventas.'
        }
        action={
          <div className="actions">
            <IconButton aria-label="Actualizar caja" onClick={reload}>
              <Refresh />
            </IconButton>
            <Button
              variant="contained"
              disabled={(!admin && !canOperate) || busy || cash.loading || !!cash.error}
              onClick={() => setExpenseOpen(true)}
            >
              Registrar gasto
            </Button>
            <Button
              variant={session ? 'outlined' : 'contained'}
              startIcon={session ? <LockOutlined /> : <Add />}
              disabled={busy || (!!session && !canOperate) || cash.loading || !!cash.error}
              onClick={() => {
                setModal(session ? 'close' : 'open');
                setError('');
              }}
            >
              {session ? 'Cerrar caja' : 'Abrir caja'}
            </Button>
          </div>
        }
      />
      {message && (
        <Alert severity="success" onClose={() => setMessage('')}>
          {message}
        </Alert>
      )}
      {error && !modal && <Alert severity="error">{error}</Alert>}
      <ResourceState loading={cash.loading} error={cash.error} retry={cash.reload} />
      {admin && (
        <div className="stats-grid">
          <div className="stat">
            <span>Total vendido</span>
            <strong>{money(cash.data?.summary?.totalCents || 0)}</strong>
            <small>{cash.data?.summary?.count || 0} ventas en este turno</small>
          </div>
          <div className="stat">
            <span>Efectivo esperado</span>
            <strong>{money(cash.data?.summary?.expectedCents || 0)}</strong>
            <small>Fondo: {money(session?.openingCents || 0)}</small>
          </div>
          <div className="stat">
            <span>Tarjetas</span>
            <strong>{money(cash.data?.summary?.CARD || 0)}</strong>
            <small>Fuera del arqueo de efectivo</small>
          </div>
          <div className="stat">
            <span>Transferencias</span>
            <strong>{money(cash.data?.summary?.TRANSFER || 0)}</strong>
            <small>Fuera del arqueo de efectivo</small>
          </div>
        </div>
      )}
      {!admin && (
        <Alert severity="info">
          Caja {session ? 'abierta' : 'cerrada'}. El equipo de Mostrador puede operar la misma caja.
          El cierre registra el efectivo contado sin mostrar totales de ventas.
        </Alert>
      )}
      <div className="pos-layout">
        <section className="surface">
          <div className="surface-heading">
            <h2>Nueva venta</h2>
            <TextField
              label="Buscar producto"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              style={{ maxWidth: 240 }}
            />
          </div>
          <ResourceState
            loading={products.loading}
            error={products.error}
            retry={products.reload}
          />
          <div className="pos-products">
            {available
              .filter((p) => p.name.toLowerCase().includes(search.toLowerCase()))
              .map((p) => (
                <button
                  key={p._id}
                  disabled={!canOperate || busy}
                  onClick={() =>
                    changeCart(
                      p._id,
                      Math.min(
                        1000,
                        Math.round(((cart[p._id] || 0) + (p.unit === 'kg' ? 0.25 : 1)) * 1000) /
                          1000,
                      ),
                    )
                  }
                >
                  <span className="eyebrow">{p.category}</span>
                  <strong>{p.name}</strong>
                  <span>
                    {money(p.priceCents)} <small>/ {p.unit}</small>
                  </span>
                  <Add fontSize="small" />
                </button>
              ))}
          </div>
          {!session && <Empty>Abrí la caja para habilitar las ventas.</Empty>}
        </section>
        <section className="surface sale-ticket">
          <h2>Detalle de venta</h2>
          {!selected.length && <Empty>Seleccioná productos del listado.</Empty>}
          {selected.map((p) => (
            <div className="ticket-line" key={p._id}>
              <strong>{p.name}</strong>
              <IconButton
                disabled={busy}
                aria-label={`Quitar ${p.name}`}
                size="small"
                onClick={() => changeCart(p._id, 0)}
              >
                <Close fontSize="small" />
              </IconButton>
              <QuantityPicker
                name={p.name}
                unit={p.unit}
                value={cart[p._id]}
                disabled={busy}
                onChange={(quantity) => changeCart(p._id, quantity)}
              />
              <span>{money(Math.round(p.priceCents * cart[p._id]))}</span>
            </div>
          ))}
          <div className="ticket-total">
            <span>Total</span>
            <strong>{money(total)}</strong>
          </div>
          <TextField
            select
            label="Medio de pago"
            value={payment}
            disabled={busy}
            onChange={(e) => {
              setPayment(e.target.value);
              setReceived('');
              key.current = crypto.randomUUID();
            }}
          >
            {Object.entries(payments).map(([k, v]) => (
              <MenuItem key={k} value={k}>
                {v}
              </MenuItem>
            ))}
          </TextField>
          {payment === 'CASH' && (
            <div className="cash-change-panel">
              <TextField
                label="Efectivo recibido (ARS)"
                value={received}
                disabled={busy || !canOperate || !selected.length}
                onChange={(e) => setReceived(e.target.value)}
                inputProps={{ inputMode: 'decimal', maxLength: 14 }}
                placeholder="Ej.: 10000"
                fullWidth
                error={received !== '' && !validReceived}
                helperText={
                  received !== '' && !validReceived
                    ? 'Ingresá un monto positivo, con hasta 2 decimales y sin separador de miles.'
                    : 'Importe que te entrega el cliente.'
                }
              />
              <Button
                size="small"
                disabled={busy || !canOperate || !selected.length}
                onClick={() => setReceived((total / 100).toFixed(2))}
              >
                Paga justo
              </Button>
              <div className="cash-change-result" role="status" aria-live="polite">
                <span>
                  {validReceived && receivedCents < total ? 'Falta cobrar' : 'Vuelto a entregar'}
                </span>
                <strong>{validReceived ? money(Math.abs(receivedCents - total)) : '—'}</strong>
                <small>
                  {validReceived
                    ? receivedCents < total
                      ? 'El efectivo recibido no cubre el total.'
                      : 'Pesos argentinos (ARS)'
                    : 'Ingresá el efectivo para calcular el vuelto.'}
                </small>
              </div>
            </div>
          )}
          <TextField
            label="Descripción de la venta (opcional)"
            value={description}
            multiline
            minRows={2}
            disabled={busy}
            onChange={(e) => {
              setDescription(e.target.value);
              key.current = crypto.randomUUID();
            }}
            inputProps={{ maxLength: 500 }}
          />
          <Button
            variant="contained"
            onClick={sell}
            disabled={
              !canOperate ||
              busy ||
              !selected.length ||
              (payment === 'CASH' && !cashReady) ||
              selected.some((p) => !Number.isFinite(cart[p._id]) || cart[p._id] <= 0)
            }
          >
            {busy ? 'Registrando…' : `Cobrar ${money(total)}`}
          </Button>
          <small>Verificá la recepción del pago antes de registrar.</small>
        </section>
      </div>
      <section className="surface">
        <div className="surface-heading">
          <h2>Ventas del turno</h2>
          <span className="muted">Ediciones registradas en auditoría</span>
        </div>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Hora</th>
                <th>Productos</th>
                <th>Descripción</th>
                <th>Medio de pago</th>
                <th>Total</th>
                <th>Acción</th>
              </tr>
            </thead>
            <tbody>
              {cash.data?.sales?.map((s) => (
                <tr key={s._id}>
                  <td>{dateTime(s.createdAt)}</td>
                  <td>{s.items.map((i) => `${i.quantity} × ${i.name}`).join(', ')}</td>
                  <td className="expense-description">{s.description || '—'}</td>
                  <td>{payments[s.paymentMethod]}</td>
                  <td className="price">{money(s.totalCents)}</td>
                  <td>
                    <Button disabled={busy} onClick={() => setEditing(s)}>
                      Editar venta
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!cash.data?.sales?.length && <Empty>Aún no hay ventas en este turno.</Empty>}
      </section>
      {admin && <ExpenseHistory key={expenseVersion} />}
      {editing && (
        <SaleEditor
          sale={editing}
          products={products.data || []}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setMessage('Venta actualizada correctamente.');
            void cash.reload();
          }}
        />
      )}
      {expenseOpen && (
        <ExpenseDialog
          business={admin && !session}
          onClose={() => setExpenseOpen(false)}
          onSaved={() => {
            setMessage('Gasto registrado correctamente.');
            setExpenseVersion((v) => v + 1);
            void cash.reload();
          }}
        />
      )}
      <Dialog open={!!modal} onClose={() => !busy && setModal(null)} fullWidth maxWidth="sm">
        <form onSubmit={submitSession}>
          <DialogTitle>
            {modal === 'open' ? 'Abrir una nueva caja' : 'Cerrar y arquear caja'}
          </DialogTitle>
          <DialogContent className="form-stack">
            {modal === 'close' && admin && (
              <Alert severity="info">
                Esperado en efectivo: {money(cash.data?.summary?.expectedCents || 0)}. Tarjetas y
                transferencias no forman parte del efectivo contado. Los gastos en efectivo ya están
                descontados. El cierre es definitivo.
              </Alert>
            )}
            <TextField
              autoFocus
              label={
                modal === 'open' ? 'Fondo inicial en efectivo (ARS)' : 'Efectivo contado (ARS)'
              }
              name="amount"
              type="number"
              required
              inputProps={{ min: 0, max: 1000000, step: 0.01 }}
            />
            {modal === 'close' && (
              <TextField
                label="Observaciones del arqueo"
                name="note"
                multiline
                minRows={2}
                inputProps={{ maxLength: 500 }}
              />
            )}
            {error && <Alert severity="error">{error}</Alert>}
          </DialogContent>
          <DialogActions>
            <Button disabled={busy} onClick={() => setModal(null)}>
              Cancelar
            </Button>
            <Button type="submit" variant="contained" disabled={busy}>
              {busy ? 'Guardando…' : modal === 'open' ? 'Abrir caja' : 'Confirmar cierre'}
            </Button>
          </DialogActions>
        </form>
      </Dialog>
    </>
  );
}
