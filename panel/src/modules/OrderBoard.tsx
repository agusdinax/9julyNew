import { usePayments, paymentDiscount, discountAmount } from './PaymentMethods';
import { useRef, useState } from 'react';
import {
  Alert,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  MenuItem,
  TextField,
} from '@mui/material';
import { api, dateTime, Empty, money, type Order, type Sale } from '@9julio/ui';
import SaleReceiptDialog from './SaleReceiptDialog';
const statuses: Record<string, string> = {
  PENDING: 'Recibido',
  CONFIRMED: 'Confirmado',
  READY: 'Listo para retirar',
  COMPLETED: 'Entregado',
  CANCELLED: 'Cancelado',
};
const next: Record<string, string> = {
  PENDING: 'CONFIRMED',
  CONFIRMED: 'READY',
  READY: 'COMPLETED',
};
export default function OrderBoard({
  orders,
  reload,
}: {
  orders: Order[];
  reload: () => Promise<void>;
}) {
  const methods = usePayments();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [charging, setCharging] = useState<Order | null>(null);
  const [receipt, setReceipt] = useState<Sale | null>(null);
  const [payment, setPayment] = useState('CASH');
  const discountPercent = paymentDiscount(methods.data?.find((m) => m.code === payment));
  const discount = discountAmount(charging?.totalCents || 0, discountPercent);
  const key = useRef(crypto.randomUUID());
  async function update(order: Order, status: string) {
    setBusy(true);
    setError('');
    try {
      await api(`/orders/${order._id}/status`, { method: 'PATCH', body: { status } });
      await reload();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function charge() {
    if (!charging) return;
    setBusy(true);
    setError('');
    try {
      const sale = await api<Sale>('/cash/sales', {
        method: 'POST',
        body: {
          orderId: charging._id,
          idempotencyKey: key.current,
          paymentMethod: payment,
          items: charging.items.map((i) => ({ productId: i.productId, quantity: i.quantity })),
        },
      });
      setCharging(null);
      setReceipt(sale);
      await reload();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      {error && !charging && <Alert severity="error">{error}</Alert>}
      {receipt && <SaleReceiptDialog sale={receipt} onClose={() => setReceipt(null)} />}
      <div className="order-grid">
        {orders.map((o) => (
          <article className="surface order-card" key={o._id}>
            <div className="surface-heading">
              <strong>#{o._id.slice(-6).toUpperCase()}</strong>
              <Chip
                size="small"
                label={statuses[o.status]}
                color={o.status === 'READY' ? 'success' : 'default'}
              />
            </div>
            <h3>{o.customerName}</h3>
            <span className="muted">
              {o.phone} · {dateTime(o.createdAt)}
            </span>
            <ul>
              {o.items.map((i) => (
                <li key={i.productId}>
                  <span>
                    {i.quantity} {i.unit} × {i.name}
                  </span>
                  <strong>{money(i.totalCents)}</strong>
                </li>
              ))}
            </ul>
            {o.note && <p className="order-note">{o.note}</p>}
            <div className="ticket-total">
              <span>{o.paid ? 'Subtotal del pedido (pagado)' : 'Pendiente de cobro'}</span>
              <strong>{money(o.totalCents)}</strong>
            </div>
            <div className="actions">
              {next[o.status] && (
                <Button
                  disabled={busy || (o.status === 'READY' && !o.paid)}
                  variant="outlined"
                  onClick={() => update(o, next[o.status])}
                >
                  {statuses[next[o.status]]}
                </Button>
              )}
              {!o.paid && o.status !== 'CANCELLED' && (
                <Button
                  disabled={busy}
                  variant="contained"
                  onClick={() => {
                    setPayment(methods.data?.find((m) => m.active)?.code || '');
                    setCharging(o);
                    setError('');
                    key.current = crypto.randomUUID();
                  }}
                >
                  Cobrar en caja
                </Button>
              )}
              {!o.paid && next[o.status] && (
                <Button
                  disabled={busy}
                  color="inherit"
                  onClick={() => {
                    if (window.confirm('¿Cancelar este pedido?')) void update(o, 'CANCELLED');
                  }}
                >
                  Cancelar
                </Button>
              )}
            </div>
          </article>
        ))}
      </div>
      {!orders.length && <Empty>No hay pedidos pendientes para mostrar.</Empty>}
      <Dialog open={!!charging} onClose={() => !busy && setCharging(null)} fullWidth maxWidth="xs">
        <DialogTitle>Cobrar pedido</DialogTitle>
        <DialogContent className="form-stack">
          <Alert severity="info">
            Se registrará {money((charging?.totalCents || 0) - discount)} en la caja abierta.
            Confirmá que recibiste el pago.
          </Alert>
          {discountPercent > 0 && (
            <Alert severity="success">
              Descuento {discountPercent}%: −{money(discount)}
            </Alert>
          )}
          <TextField
            select
            label="Medio de pago"
            disabled={busy}
            value={payment}
            onChange={(e) => {
              setPayment(e.target.value);
              key.current = crypto.randomUUID();
            }}
          >
            {methods.data
              ?.filter((m) => m.active)
              .map((m) => (
                <MenuItem key={m.code} value={m.code}>
                  {m.label}
                </MenuItem>
              ))}
          </TextField>
          {error && <Alert severity="error">{error}</Alert>}
        </DialogContent>
        <DialogActions>
          <Button disabled={busy} onClick={() => setCharging(null)}>
            Volver
          </Button>
          <Button disabled={busy} variant="contained" onClick={charge}>
            {busy ? 'Registrando…' : 'Confirmar pago recibido'}
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
