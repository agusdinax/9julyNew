import { useState } from 'react';
import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle } from '@mui/material';
import PrintOutlined from '@mui/icons-material/PrintOutlined';
import { money, ResourceState, useResource, type Sale, type StoreSettings } from '@9julio/ui';
import { usePayments } from './PaymentMethods';
import { printSaleTicket } from './saleTicket';

export default function SaleReceiptDialog({ sale, onClose }: { sale: Sale; onClose: () => void }) {
  const settings = useResource<{ settings: StoreSettings }>('/public/catalog');
  const methods = usePayments();
  const [error, setError] = useState('');
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs">
      <DialogTitle>Ticket de la venta</DialogTitle>
      <DialogContent className="form-stack">
        <Alert severity="success">Venta registrada por {money(sale.totalCents)}.</Alert>
        <p>
          Podés imprimir el ticket no fiscal con los datos del negocio, el detalle de la venta y el
          medio de pago.
        </p>
        <ResourceState loading={settings.loading} error={settings.error} retry={settings.reload} />
        <ResourceState loading={methods.loading} error={methods.error} retry={methods.reload} />
        {error && <Alert severity="warning">{error} La venta ya está registrada.</Alert>}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cerrar</Button>
        <Button
          variant="contained"
          startIcon={<PrintOutlined />}
          disabled={
            !settings.data?.settings ||
            settings.loading ||
            !!settings.error ||
            methods.loading ||
            !!methods.error
          }
          onClick={() => {
            setError('');
            try {
              printSaleTicket(
                sale,
                settings.data!.settings,
                methods.data?.find((m) => m.code === sale.paymentMethod)?.label ||
                  sale.paymentMethod,
              );
            } catch (e) {
              setError((e as Error).message);
            }
          }}
        >
          Imprimir ticket
        </Button>
      </DialogActions>
    </Dialog>
  );
}
