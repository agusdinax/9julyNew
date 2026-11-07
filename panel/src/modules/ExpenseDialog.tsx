import { useRef, useState } from 'react';
import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  MenuItem,
  TextField,
} from '@mui/material';
import { api, toCents } from '@9julio/ui';
export const expenseCategories: Record<string, string> = {
  DAILY: 'Gasto diario',
  SUPPLIER: 'Pago a proveedor',
  SERVICES: 'Servicios',
  SALARY: 'Sueldos',
  RENT: 'Alquiler',
  TAX: 'Impuestos',
  MAINTENANCE: 'Mantenimiento',
  OTHER: 'Otro gasto',
};
export const paymentLabels: Record<string, string> = {
  CASH: 'Efectivo',
  CARD: 'Tarjeta',
  TRANSFER: 'Transferencia',
};
export default function ExpenseDialog({
  onClose,
  onSaved,
  business = false,
}: {
  onClose: () => void;
  onSaved: () => void;
  business?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const key = useRef(crypto.randomUUID());
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    try {
      await api(business ? '/finance/expenses' : '/cash/expenses', {
        method: 'POST',
        body: {
          ...(business ? { businessDate: form.get('businessDate') } : {}),
          idempotencyKey: key.current,
          amountCents: toCents(String(form.get('amount'))),
          description: form.get('description'),
          category: form.get('category'),
          paymentMethod: form.get('paymentMethod'),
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
  return (
    <Dialog open onClose={() => !busy && onClose()} fullWidth maxWidth="sm">
      <form
        onSubmit={submit}
        onChange={() => {
          key.current = crypto.randomUUID();
        }}
      >
        <DialogTitle>Registrar gasto</DialogTitle>
        <DialogContent className="form-stack">
          <Alert severity="info">
            {business
              ? 'Gasto del negocio: disponible con caja abierta o cerrada. Se incluye en reportes y no modifica el efectivo de caja. Si pagás con dinero de la caja abierta, registralo desde Caja del día.'
              : 'El gasto queda asociado a la caja abierta. Solo los pagos en efectivo se descuentan del arqueo.'}
          </Alert>
          {business && (
            <TextField
              required
              disabled={busy}
              type="date"
              name="businessDate"
              label="Fecha del gasto"
              defaultValue={new Intl.DateTimeFormat('en-CA', {
                timeZone: 'America/Argentina/Buenos_Aires',
                year: 'numeric',
                month: '2-digit',
                day: '2-digit',
              }).format(new Date())}
              InputLabelProps={{ shrink: true }}
            />
          )}
          <TextField
            disabled={busy}
            select
            name="category"
            label="Tipo de gasto"
            defaultValue="DAILY"
          >
            {Object.entries(expenseCategories).map(([value, label]) => (
              <MenuItem key={value} value={value}>
                {label}
              </MenuItem>
            ))}
          </TextField>
          <TextField
            disabled={busy}
            required
            name="description"
            label="Descripción / proveedor"
            multiline
            minRows={2}
            inputProps={{ minLength: 3, maxLength: 500 }}
          />
          <TextField
            disabled={busy}
            required
            name="amount"
            label="Monto (ARS)"
            type="number"
            inputProps={{ min: 0.01, max: 1000000, step: 0.01 }}
          />
          <TextField
            disabled={busy}
            select
            name="paymentMethod"
            label="Medio de pago"
            defaultValue="CASH"
          >
            {Object.entries(paymentLabels).map(([value, label]) => (
              <MenuItem key={value} value={value}>
                {label}
              </MenuItem>
            ))}
          </TextField>
          {error && <Alert severity="error">{error}</Alert>}
        </DialogContent>
        <DialogActions>
          <Button disabled={busy} onClick={onClose}>
            Cancelar
          </Button>
          <Button disabled={busy} type="submit" variant="contained">
            {busy ? 'Registrando…' : 'Registrar gasto'}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}
