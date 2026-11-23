import { useTimedNotice } from './useTimedNotice';
import { useEffect, useRef, useState } from 'react';
import {
  Alert,
  Button,
  Chip,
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
import LocalOfferOutlined from '@mui/icons-material/LocalOfferOutlined';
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
  type CashReceipt,
  type StoreSettings,
  type CashState,
  type Sale,
  type Product,
  type User,
} from '@9julio/ui';
import ExpenseDialog from './ExpenseDialog';
import ExpenseHistory from './ExpenseHistory';
import QuantityPicker from './QuantityPicker';
import SaleEditor from './SaleEditor';
import { usePayments, paymentDiscount, discountAmount } from './PaymentMethods';
import SaleDetailCells from './SaleDetailCells';
import SaleReceiptDialog from './SaleReceiptDialog';
import { printCashTicket } from './cashTicket';
const manualId = '000000000000000000000001';
const normalize = (value: string) =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
export default function CashPage({ user }: { user: User }) {
  const paymentMethods = usePayments();
  const enabledPayments = paymentMethods.data?.filter((m) => m.active) || [];
  const [category, setCategory] = useState('');
  const [manual, setManual] = useState(false);
  const [manualKind, setManualKind] = useState<'free' | 'order'>('free');
  const manualLabel = manualKind === 'order' ? 'Pedidos Ya' : 'Venta libre';
  const orderPrefix = 'Pedidos Ya: ';
  const [manualAmount, setManualAmount] = useState('');
  const manualCents = /^\d+(?:[.,]\d{1,2})?$/.test(manualAmount) ? toCents(manualAmount) : 0;
  const cash = useResource<CashState>('/cash/current');
  const settings = useResource<{ settings: StoreSettings }>('/public/catalog');
  const [closingReceipt, setClosingReceipt] = useState<CashReceipt | null>(null);
  const [printError, setPrintError] = useState('');
  function printClosing(value: CashReceipt, popup?: Window | null) {
    setPrintError('');
    try {
      printCashTicket(
        value,
        settings.data?.settings.businessName || 'Panadería 9 de Julio',
        Object.fromEntries((paymentMethods.data || []).map((m) => [m.code, m.label])),
        popup,
      );
    } catch (e) {
      setPrintError((e as Error).message);
    }
  }
  const admin = user.role === 'ADMIN';
  const [description, setDescription] = useState('');
  const manualValid = !manual || (manualCents > 0 && manualCents <= 100000000);
  const [editing, setEditing] = useState<Sale | null>(null);
  const [receipt, setReceipt] = useState<Sale | null>(null);
  const [expenseOpen, setExpenseOpen] = useState(false);
  const products = useResource<Product[]>('/products');
  const [modal, setModal] = useState<'open' | 'close' | null>(null);
  const [cart, setCart] = useState<Record<string, number>>({});
  const [payment, setPayment] = useState('CASH');
  useEffect(() => {
    if (paymentMethods.data && !paymentMethods.data.some((m) => m.active && m.code === payment)) {
      setPayment(paymentMethods.data.find((m) => m.active)?.code || '');
      key.current = crypto.randomUUID();
    }
  }, [paymentMethods.data, payment]);
  const [received, setReceived] = useState('');
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useTimedNotice<string>('');
  const key = useRef<string>(crypto.randomUUID());
  const session = cash.data?.session;
  const canOperate = !!session;
  const available = products.data?.filter((p) => p.active) || [];
  const selected = available.filter((p) => cart[p._id]);
  const subtotal =
    selected.reduce((n, p) => n + Math.round(p.priceCents * cart[p._id]), 0) +
    (manual ? manualCents : 0);
  const salesChannel = manual && manualKind === 'order' ? 'PEDIDOS_YA' : 'LOCAL';
  const discountPercent = paymentDiscount(
    paymentMethods.data?.find((m) => m.code === payment),
    salesChannel,
  );
  const discount = discountAmount(subtotal, discountPercent);
  const total = subtotal - discount;
  const filtered = available.filter(
    (p) => (!category || p.category === category) && normalize(p.name).includes(normalize(search)),
  );
  const validReceived = /^\d+(?:[.,]\d{1,2})?$/.test(received.trim());
  const receivedCents = validReceived ? toCents(received.trim()) : 0;
  const cashReady = validReceived && Number.isSafeInteger(receivedCents) && receivedCents >= total;
  function changeCart(id: string, quantity: number) {
    setCart((c) => ({ ...c, [id]: quantity }));
    key.current = crypto.randomUUID();
  }
  async function reload() {
    await cash.reload();
  }
  async function submitSession(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const printWindow =
      modal === 'close' ? window.open('', '_blank', 'width=380,height=700') : null;
    if (printWindow) printWindow.document.body.textContent = 'Preparando cierre de caja…';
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
        setManual(false);
        setManualAmount('');
        setCart({});
        setReceived('');
        if (c.closingReceipt) {
          setClosingReceipt(c.closingReceipt);
          printClosing(c.closingReceipt, printWindow);
        } else {
          printWindow?.close();
        }
      }
      setModal(null);
      await reload();
    } catch (e) {
      printWindow?.close();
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
          items: [
            ...selected.map((p) => ({ productId: p._id, quantity: cart[p._id] })),
            ...(manual ? [{ productId: manualId, quantity: 1 }] : []),
          ],
          ...(manual ? { manualAmountCents: manualCents } : {}),
          paymentMethod: payment,
          salesChannel,
          description:
            manual && manualKind === 'order'
              ? (orderPrefix + description.trim()).trim()
              : description,
        },
      });
      setManual(false);
      setManualAmount('');
      setCart({});
      key.current = crypto.randomUUID();
      setReceipt(sale);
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
        <section className="surface pos-catalog">
          <div className="surface-heading pos-catalog-heading">
            <h2>Nueva venta</h2>
            <TextField
              label="Buscar producto"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pos-product-search"
              size="small"
            />
          </div>
          <ResourceState
            loading={products.loading}
            error={products.error}
            retry={products.reload}
          />
          <div className="category-pills" role="group" aria-label="Filtrar por categoría">
            {['', ...Array.from(new Set(available.map((p) => p.category)))].map((c) => (
              <Chip
                key={c}
                label={c || 'Todas'}
                clickable
                color={category === c ? 'primary' : 'default'}
                variant={category === c ? 'filled' : 'outlined'}
                aria-pressed={category === c}
                onClick={() => setCategory(c)}
              />
            ))}
          </div>
          <div className="pos-products">
            {(['free', 'order'] as const).map((kind) => (
              <button
                key={kind}
                type="button"
                className={`pos-manual-product${kind === 'order' ? ' pos-pedidosya-product' : ''}`}
                disabled={!canOperate || busy}
                aria-pressed={manual && manualKind === kind}
                onClick={() => {
                  setManual(true);
                  setManualKind(kind);
                  if (kind === 'order')
                    setDescription((value) => value.slice(0, 500 - orderPrefix.length));
                  key.current = crypto.randomUUID();
                }}
              >
                {kind === 'order' ? (
                  <img className="pedidosya-logo" src="/pedidosya.svg" alt="" aria-hidden="true" />
                ) : (
                  <span className="eyebrow">Importe personalizado</span>
                )}
                <strong>{kind === 'order' ? 'Pedidos Ya' : 'Venta libre'}</strong>
                <span>
                  {manual && manualKind === kind
                    ? 'Agregada al ticket'
                    : 'Ingresar monto y descripción'}
                </span>
                <Add fontSize="small" />
              </button>
            ))}
            {filtered.map((p) => (
              <button
                key={p._id}
                disabled={!canOperate || busy}
                onClick={() =>
                  changeCart(
                    p._id,
                    Math.min(
                      1000,
                      Math.round(((cart[p._id] || 0) + (p.unit === 'kg' ? 0.25 : 1)) * 1000) / 1000,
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
          {!filtered.length && <Empty>No hay productos que coincidan con la búsqueda.</Empty>}
          {!session && <Empty>Abrí la caja para habilitar las ventas.</Empty>}
        </section>
        <section className="surface sale-ticket">
          <h2>Detalle de venta</h2>
          {!selected.length && !manual && <Empty>Seleccioná productos del listado.</Empty>}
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
          {manual && (
            <div className="form-stack">
              <div className="actions">
                <strong>{manualLabel}</strong>
                <IconButton
                  aria-label={`Quitar ${manualLabel.toLowerCase()}`}
                  disabled={busy}
                  onClick={() => {
                    setManual(false);
                    setManualAmount('');
                    key.current = crypto.randomUUID();
                  }}
                >
                  <Close />
                </IconButton>
              </div>
              <TextField
                autoFocus
                label={`Monto de ${manualLabel.toLowerCase()} (ARS)`}
                value={manualAmount}
                disabled={busy}
                onChange={(e) => {
                  setManualAmount(e.target.value);
                  key.current = crypto.randomUUID();
                }}
                inputProps={{ inputMode: 'decimal', maxLength: 14 }}
                helperText={
                  manualKind === 'order'
                    ? 'Ingresá el importe del pedido. La descripción es opcional.'
                    : 'La observación de la venta es opcional.'
                }
                error={manualAmount !== '' && manualCents <= 0}
              />
            </div>
          )}
          <ResourceState
            loading={paymentMethods.loading}
            error={paymentMethods.error}
            retry={paymentMethods.reload}
          />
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
            {enabledPayments.map(({ code: k, label: v }) => (
              <MenuItem key={k} value={k}>
                {v}
              </MenuItem>
            ))}
          </TextField>
          <section
            className={`payment-summary${discountPercent > 0 ? ' has-discount' : ''}`}
            aria-label="Resumen del cobro"
            aria-live="polite"
            aria-atomic="true"
          >
            {discountPercent > 0 && (
              <>
                <div className="payment-discount-heading">
                  <span className="payment-discount-icon">
                    <LocalOfferOutlined fontSize="small" />
                  </span>
                  <div>
                    <strong>Descuento aplicado</strong>
                    <span>
                      Pagando con {paymentMethods.data?.find((m) => m.code === payment)?.label}
                    </span>
                  </div>
                  <span className="payment-discount-percent">−{discountPercent}%</span>
                </div>
                <dl className="payment-breakdown">
                  <div>
                    <dt>Subtotal</dt>
                    <dd>{money(subtotal)}</dd>
                  </div>
                  <div className="payment-saving">
                    <dt>Ahorrás</dt>
                    <dd>−{money(discount)}</dd>
                  </div>
                </dl>
              </>
            )}
            {salesChannel === 'PEDIDOS_YA' && discountPercent === 0 && (
              <div className="payment-channel-note">
                <strong>Pedidos Ya</strong>
                <span>Sin descuento · se cobra el importe completo</span>
              </div>
            )}
            <div className="payment-summary-total">
              <span>Total a cobrar</span>
              <strong>{money(total)}</strong>
            </div>
          </section>
          {payment === 'CASH' && (
            <div className="cash-change-panel">
              <TextField
                label="Efectivo recibido (ARS)"
                value={received}
                disabled={busy || !canOperate || (!selected.length && !manual)}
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
                disabled={busy || !canOperate || (!selected.length && !manual)}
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
            label={
              manual
                ? manualKind === 'order'
                  ? 'Descripción del pedido (opcional)'
                  : 'Observación de la venta libre (opcional)'
                : 'Descripción de la venta (opcional)'
            }
            value={description}
            multiline
            minRows={2}
            disabled={busy}
            onChange={(e) => {
              setDescription(e.target.value);
              key.current = crypto.randomUUID();
            }}
            inputProps={{
              maxLength: manual && manualKind === 'order' ? 500 - orderPrefix.length : 500,
            }}
          />
          <Button
            variant="contained"
            onClick={sell}
            disabled={
              !canOperate ||
              busy ||
              (!selected.length && !manual) ||
              !manualValid ||
              !enabledPayments.some((m) => m.code === payment) ||
              (payment === 'CASH' && !cashReady) ||
              selected.some((p) => !Number.isFinite(cart[p._id]) || cart[p._id] <= 0)
            }
          >
            {busy ? 'Registrando…' : `Cobrar ${money(total)}`}
          </Button>
          <small>Verificá la recepción del pago antes de registrar.</small>
        </section>
      </div>
      {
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
                  <th>Registrado por</th>
                  <th>Acción</th>
                </tr>
              </thead>
              <tbody>
                {cash.data?.sales?.map((s) => (
                  <tr key={s._id}>
                    <SaleDetailCells sale={s} methods={paymentMethods.data || []} />
                    <td>
                      {typeof s.createdBy === 'object' ? s.createdBy?.name || 'Usuario' : 'Usuario'}
                    </td>
                    <td>
                      {admin && (
                        <Button disabled={busy} onClick={() => setEditing(s)}>
                          Editar venta
                        </Button>
                      )}
                      <Button onClick={() => setReceipt(s)}>Imprimir ticket</Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!cash.data?.sales?.length && <Empty>Aún no hay ventas en este turno.</Empty>}
        </section>
      }
      <ExpenseHistory
        expenses={cash.data?.expenses || []}
        editable={admin && !!session}
        onSaved={() => {
          setMessage('Gasto actualizado correctamente.');
          void cash.reload();
        }}
      />
      {receipt && <SaleReceiptDialog sale={receipt} onClose={() => setReceipt(null)} />}
      <Dialog
        open={!!closingReceipt}
        onClose={() => setClosingReceipt(null)}
        fullWidth
        maxWidth="xs"
      >
        <DialogTitle>Caja cerrada</DialogTitle>
        <DialogContent>
          <Alert severity="success">El cierre quedó guardado.</Alert>
          <p> Se generó un ticket de cierre con el arqueo de efectivo. Podés reimprimirlo si lo necesitás.</p>
          {printError && <Alert severity="warning">{printError} La caja ya está cerrada.</Alert>}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setClosingReceipt(null)}>Cerrar</Button>
          <Button onClick={() => closingReceipt && printClosing(closingReceipt)}>
            Reimprimir ticket
          </Button>
        </DialogActions>
      </Dialog>
      {admin && editing && (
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
