import { useState } from 'react';
import {
  Alert,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  Switch,
  TextField,
} from '@mui/material';
import LocalOfferOutlined from '@mui/icons-material/LocalOfferOutlined';
import { api, money, ResourceState } from '@9julio/ui';
import { usePayments, type PaymentMethod } from './PaymentMethods';
import { useTimedNotice } from './useTimedNotice';

export default function Discounts() {
  const methods = usePayments();
  const [editing, setEditing] = useState<PaymentMethod | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [percent, setPercent] = useState('10');
  const [pedidosYa, setPedidosYa] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useTimedNotice<string>('');
  function edit(method: PaymentMethod) {
    setEditing(method);
    setEnabled(method.discountEnabled || false);
    setPercent(String(method.discountPercent || 10));
    setPedidosYa(method.discountPedidosYa || false);
    setError('');
  }
  return (
    <section className="surface configuration-card">
      <header className="configuration-card-heading">
        <span className="configuration-icon">
          <LocalOfferOutlined />
        </span>
        <h2>Descuentos</h2>
        <p>Elegí un medio de pago y definí su descuento. Se aplica automáticamente al cobrar.</p>
      </header>
      <ResourceState loading={methods.loading} error={methods.error} retry={methods.reload} />
      {notice && (
        <Alert severity="success" onClose={() => setNotice('')}>
          {notice}
        </Alert>
      )}
      <div className="configuration-list">
        {methods.data
          ?.filter((m) => !m.deleted)
          .map((method) => (
            <div
              className={`configuration-row${method.discountEnabled && method.active ? '' : ' is-inactive'}`}
              key={method.code}
            >
              <div className="configuration-item-name">
                <strong>{method.label}</strong>
                <span>
                  {!method.active
                    ? 'Medio de pago deshabilitado'
                    : method.discountEnabled
                      ? `Local y pedidos web · Pedidos Ya ${method.discountPedidosYa ? 'incluido' : 'sin descuento'}`
                      : 'Sin descuento'}
                </span>
              </div>
              <div className="configuration-item-actions">
                <Chip
                  size="small"
                  label={method.discountEnabled ? `${method.discountPercent}%` : 'Desactivado'}
                  color={method.discountEnabled && method.active ? 'success' : 'default'}
                />
                <Button
                  size="small"
                  onClick={() => edit(method)}
                  aria-label={`Configurar descuento de ${method.label}`}
                >
                  Configurar
                </Button>
              </div>
            </div>
          ))}
      </div>
      <p className="configuration-footnote">
        Solo el administrador puede modificar estas reglas. Los cambios se aplican a nuevas ventas y
        no alteran los cobros anteriores.
      </p>
      <Dialog open={!!editing} onClose={() => !busy && setEditing(null)} fullWidth maxWidth="sm">
        <form
          onSubmit={async (event) => {
            event.preventDefault();
            if (!editing || busy) return;
            setBusy(true);
            setError('');
            try {
              await api(`/payment-methods/${editing.code}`, {
                method: 'PATCH',
                body: {
                  discountEnabled: enabled,
                  discountPercent: Number(percent),
                  discountPedidosYa: pedidosYa,
                },
              });
              setNotice(`Descuento de ${editing.label} actualizado.`);
              setEditing(null);
              await methods.reload();
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <DialogTitle>Descuento en {editing?.label}</DialogTitle>
          <DialogContent className="form-stack">
            <FormControlLabel
              label="Aplicar descuento con este medio de pago"
              control={
                <Switch
                  checked={enabled}
                  disabled={busy}
                  onChange={(_, checked) => setEnabled(checked)}
                />
              }
            />
            <TextField
              label="Porcentaje de descuento"
              type="number"
              value={percent}
              disabled={busy || !enabled}
              required={enabled}
              onChange={(e) => setPercent(e.target.value)}
              inputProps={{ min: 0.01, max: 100, step: 0.01 }}
              helperText="Por ejemplo, 10 equivale a un 10%."
            />
            <fieldset className="discount-scope">
              <legend>Dónde aplica</legend>
              <p>Local, ventas libres y pedidos web.</p>
              <FormControlLabel
                label="Aplicar también en Pedidos Ya"
                control={
                  <Switch
                    checked={pedidosYa}
                    disabled={busy || !enabled}
                    onChange={(_, checked) => setPedidosYa(checked)}
                  />
                }
              />
              <small className="muted">
                Si está desactivado, la venta completa de Pedidos Ya se cobra sin este descuento.
              </small>
            </fieldset>
            {enabled && Number(percent) > 0 && Number(percent) <= 100 && (
              <Alert severity="info">
                En una venta de {money(1000000)}, se cobra{' '}
                {money(1000000 - Math.round((1000000 * Number(percent)) / 100))}.
                {!pedidosYa && ' En Pedidos Ya se cobra el importe completo.'}
              </Alert>
            )}
            {error && <Alert severity="error">{error}</Alert>}
          </DialogContent>
          <DialogActions>
            <Button disabled={busy} onClick={() => setEditing(null)}>
              Cancelar
            </Button>
            <Button type="submit" variant="contained" disabled={busy}>
              {busy ? 'Guardando…' : 'Guardar cambios'}
            </Button>
          </DialogActions>
        </form>
      </Dialog>
    </section>
  );
}
