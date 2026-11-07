import { useState } from 'react';
import { Alert, Button, Chip, Tab, Tabs } from '@mui/material';
import {
  api,
  dateTime,
  Empty,
  PageTitle,
  ResourceState,
  useResource,
  type Order,
} from '@9julio/ui';
import OrderBoard from './OrderBoard';
type Inquiry = {
  _id: string;
  customerName: string;
  phone: string;
  message: string;
  status: string;
  createdAt: string;
};
export default function OrdersPage({ admin }: { admin: boolean }) {
  const orders = useResource<Order[]>('/orders');
  const inquiries = useResource<Inquiry[]>('/inquiries', admin);
  const [tab, setTab] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function update(path: string, body: unknown) {
    setBusy(true);
    setError('');
    try {
      await api(path, { method: 'PATCH', body });
      await inquiries.reload();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <PageTitle
        eyebrow="ATENCIÓN AL CLIENTE"
        title={admin ? 'Pedidos y consultas' : 'Pedidos pendientes del día'}
        description={
          admin
            ? 'De la web al mostrador, sin perder el hilo.'
            : 'Recibidos, confirmados y listos para retirar de hoy.'
        }
        action={
          <Button
            onClick={() => {
              void orders.reload();
              if (admin) void inquiries.reload();
            }}
          >
            Actualizar
          </Button>
        }
      />
      {admin && (
        <Tabs value={tab} onChange={(_, v) => setTab(v)}>
          <Tab label="Pedidos web" />
          <Tab label="Consultas" />
        </Tabs>
      )}
      {error && <Alert severity="error">{error}</Alert>}
      {tab === 0 || !admin ? (
        <>
          <ResourceState loading={orders.loading} error={orders.error} retry={orders.reload} />
          <OrderBoard orders={orders.data || []} reload={orders.reload} />
        </>
      ) : (
        <>
          {' '}
          <ResourceState
            loading={inquiries.loading}
            error={inquiries.error}
            retry={inquiries.reload}
          />
          <div className="order-grid">
            {inquiries.data?.map((i) => (
              <article key={i._id} className="surface order-card">
                <div className="surface-heading">
                  <h3>{i.customerName}</h3>
                  <Chip size="small" label={i.status === 'NEW' ? 'Por responder' : 'Resuelta'} />
                </div>
                <span className="muted">
                  {i.phone} · {dateTime(i.createdAt)}
                </span>
                <p className="inquiry-text">{i.message}</p>
                <Button
                  disabled={busy}
                  onClick={() =>
                    update(`/inquiries/${i._id}`, {
                      status: i.status === 'NEW' ? 'RESOLVED' : 'NEW',
                    })
                  }
                >
                  {i.status === 'NEW' ? 'Marcar como resuelta' : 'Volver a pendiente'}
                </Button>
              </article>
            ))}
          </div>
          {!inquiries.loading && !inquiries.data?.length && (
            <Empty>No hay consultas pendientes.</Empty>
          )}
        </>
      )}
    </>
  );
}
