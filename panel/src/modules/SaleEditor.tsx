import { usePayments, paymentDiscount, discountAmount } from './PaymentMethods';
import { useState } from 'react';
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
import Close from '@mui/icons-material/Close';
import { api, money, toCents, ResourceState, type Sale, type Product } from '@9julio/ui';
import QuantityPicker from './QuantityPicker';

export default function SaleEditor({
  sale,
  products,
  onClose,
  onSaved,
}: {
  sale: Sale;
  products: Product[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const methods = usePayments();
  const paymentLabels = Object.fromEntries(
    (methods.data || [])
      .filter((m) => m.active || m.code === sale.paymentMethod)
      .map((m) => [m.code, m.label]),
  );
  const [items, setItems] = useState(
    sale.items.map((i) => ({ ...i, price: String(i.priceCents / 100) })),
  );
  const [payment, setPayment] = useState(sale.paymentMethod);
  const [description, setDescription] = useState(sale.description || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const subtotal = items.reduce(
    (sum, i) => sum + Math.round(Number(i.price) * 100 * i.quantity),
    0,
  );
  const discountPercent =
    payment === sale.paymentMethod
      ? sale.discountPercent || 0
      : paymentDiscount(
          methods.data?.find((m) => m.code === payment),
          sale.salesChannel ||
            (sale.description?.startsWith('Pedidos Ya:') ? 'PEDIDOS_YA' : 'LOCAL'),
        );
  const discount = discountAmount(subtotal, discountPercent);
  const total = subtotal - discount;
  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api(`/cash/sales/${sale._id}`, {
        method: 'PATCH',
        body: {
          revision: sale.revision || 0,
          description,
          paymentMethod: payment,
          items: items.map((i) => ({
            productId: i.productId,
            quantity: i.quantity,
            priceCents: toCents(i.price),
          })),
        },
      });
      onSaved();
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function add(id: string) {
    const p = products.find((p) => p._id === id);
    if (!p) return;
    setItems((list) => [
      ...list,
      {
        productId: p._id,
        name: p.name,
        unit: p.unit,
        quantity: p.unit === 'kg' ? 0.25 : 1,
        priceCents: p.priceCents,
        totalCents: 0,
        price: String(p.priceCents / 100),
      },
    ]);
  }
  return (
    <Dialog open onClose={() => !busy && onClose()} maxWidth="sm" fullWidth>
      <form onSubmit={save}>
        <DialogTitle>Editar venta #{sale._id.slice(-6).toUpperCase()}</DialogTitle>
        <DialogContent className="form-stack">
          <Alert severity="info">
            Los cambios modifican esta venta y el saldo del turno. El precio del catálogo no cambia.
            Se guardará quién hizo la modificación.
          </Alert>
          <ResourceState loading={methods.loading} error={methods.error} retry={methods.reload} />
          {items.map((item) => (
            <section className="sale-edit-line" key={item.productId}>
              <div className="sale-edit-heading">
                <strong>{item.name}</strong>
                <IconButton
                  aria-label={`Quitar ${item.name} de la venta`}
                  disabled={busy || items.length === 1}
                  onClick={() =>
                    setItems((list) => list.filter((i) => i.productId !== item.productId))
                  }
                >
                  <Close />
                </IconButton>
              </div>
              <QuantityPicker
                name={item.name}
                unit={item.unit}
                value={item.quantity}
                disabled={busy || item.productId === '000000000000000000000001'}
                onChange={(quantity) =>
                  setItems((list) =>
                    list.map((i) => (i.productId === item.productId ? { ...i, quantity } : i)),
                  )
                }
              />
              <TextField
                required
                disabled={busy}
                type="number"
                label={`Precio por ${item.unit} (ARS) de ${item.name}`}
                value={item.price}
                onChange={(e) =>
                  setItems((list) =>
                    list.map((i) =>
                      i.productId === item.productId ? { ...i, price: e.target.value } : i,
                    ),
                  )
                }
                inputProps={{
                  min: item.productId === '000000000000000000000001' ? 0.01 : 0,
                  max: 1000000,
                  step: 0.01,
                }}
              />
              <span>Subtotal: {money(Math.round(Number(item.price) * 100 * item.quantity))}</span>
            </section>
          ))}
          <TextField
            select
            label="Agregar producto"
            value=""
            disabled={busy}
            onChange={(e) => add(e.target.value)}
          >
            <MenuItem disabled value="">
              Seleccionar
            </MenuItem>
            {products
              .filter((p) => p.active && !items.some((i) => i.productId === p._id))
              .map((p) => (
                <MenuItem key={p._id} value={p._id}>
                  {p.name}
                </MenuItem>
              ))}
          </TextField>
          <TextField
            select
            label="Medio de pago"
            value={payment}
            disabled={busy}
            onChange={(e) => setPayment(e.target.value)}
          >
            {Object.entries(paymentLabels).map(([k, v]) => (
              <MenuItem key={k} value={k}>
                {v}
              </MenuItem>
            ))}
          </TextField>
          <TextField
            label="Descripción de la venta (opcional)"
            required={items.some((i) => i.productId === '000000000000000000000001')}
            multiline
            minRows={2}
            value={description}
            disabled={busy}
            onChange={(e) => setDescription(e.target.value)}
            inputProps={{ maxLength: 500 }}
          />
          {discountPercent > 0 && (
            <Alert severity="success">
              Subtotal: {money(subtotal)} · Descuento {discountPercent}%: −{money(discount)}
            </Alert>
          )}
          <div className="ticket-total">
            <span>Nuevo total</span>
            <strong>{money(Number.isFinite(total) ? total : 0)}</strong>
          </div>
          {error && <Alert severity="error">{error}</Alert>}
        </DialogContent>
        <DialogActions>
          <Button disabled={busy} onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" variant="contained" disabled={busy || !items.length}>
            {busy ? 'Guardando…' : 'Guardar cambios'}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}
