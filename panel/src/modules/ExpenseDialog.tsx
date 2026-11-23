import { usePayments } from './PaymentMethods';
import { useExpenseCategories } from './ExpenseCategories';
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
import { api, toCents, ResourceState, type Expense } from '@9julio/ui';
export const paymentLabels: Record<string, string> = {
  CASH: 'Efectivo',
  CARD: 'Tarjeta',
  TRANSFER: 'Transferencia',
};
export default function ExpenseDialog({
  onClose,
  onSaved,
  business = false,
  expense,
}: {
  onClose: () => void;
  onSaved: () => void;
  business?: boolean;
  expense?: Expense;
}) {
  const methods = usePayments();
  const categories = useExpenseCategories();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const key = useRef(crypto.randomUUID());
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    try {
      await api(
        expense
          ? `/cash/expenses/${expense._id}`
          : business
            ? '/finance/expenses'
            : '/cash/expenses',
        {
          method: expense ? 'PATCH' : 'POST',
          body: {
            ...(business ? { businessDate: form.get('businessDate') } : {}),
            ...(expense ? { revision: expense.revision || 0 } : { idempotencyKey: key.current }),
            amountCents: toCents(String(form.get('amount'))),
            description: form.get('description'),
            category: form.get('category'),
            paymentMethod: form.get('paymentMethod'),
          },
        },
      );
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
        <DialogTitle>{expense ? 'Editar gasto' : 'Registrar gasto'}</DialogTitle>
        <DialogContent className="form-stack">
          <Alert severity="info">
            {business
              ? 'El gasto se asigna a la última caja de la fecha elegida, incluso si ya cerró. Los pagos en efectivo descuentan del efectivo esperado. Si ese día no tiene caja, el gasto queda en Reportes.'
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
          {categories.data && (
            <TextField
              disabled={busy}
              select
              name="category"
              label="Tipo de gasto"
              defaultValue={expense?.category || categories.data?.find((c) => c.active)?.code || ''}
              required
            >
              {categories.data
                ?.filter((c) => c.active || c.code === expense?.category)
                .map(({ code, label }) => (
                  <MenuItem key={code} value={code}>
                    {label}
                  </MenuItem>
                ))}
            </TextField>
          )}
          <ResourceState
            loading={categories.loading}
            error={categories.error}
            retry={categories.reload}
          />
          <TextField
            disabled={busy}
            required
            name="description"
            defaultValue={expense?.description || ''}
            label="Descripción / proveedor"
            multiline
            minRows={2}
            inputProps={{ minLength: 3, maxLength: 500 }}
          />
          <TextField
            disabled={busy}
            required
            name="amount"
            defaultValue={expense ? expense.amountCents / 100 : ''}
            label="Monto (ARS)"
            type="number"
            inputProps={{ min: 0.01, max: 1000000, step: 0.01 }}
          />
          {methods.data && (
            <TextField
              disabled={busy}
              select
              name="paymentMethod"
              label="Medio de pago"
              defaultValue={
                expense?.paymentMethod || methods.data?.find((m) => m.active)?.code || ''
              }
              required
            >
              {(methods.data || [])
                .filter((m) => m.active || m.code === expense?.paymentMethod)
                .map(({ code: value, label }) => (
                  <MenuItem key={value} value={value}>
                    {label}
                  </MenuItem>
                ))}
            </TextField>
          )}
          <ResourceState loading={methods.loading} error={methods.error} retry={methods.reload} />
          {error && <Alert severity="error">{error}</Alert>}
        </DialogContent>
        <DialogActions>
          <Button disabled={busy} onClick={onClose}>
            Cancelar
          </Button>
          <Button
            disabled={
              busy ||
              methods.loading ||
              !!methods.error ||
              !methods.data?.some((m) => m.active) ||
              categories.loading ||
              !!categories.error ||
              !categories.data?.some((c) => c.active)
            }
            type="submit"
            variant="contained"
          >
            {busy ? 'Registrando…' : 'Registrar gasto'}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}
