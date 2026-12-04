import { useState } from 'react';
import ProductionProductFields from './ProductionProductFields';
import Refresh from '@mui/icons-material/Refresh';
import Add from '@mui/icons-material/Add';
import CheckCircleOutline from '@mui/icons-material/CheckCircleOutline';
import EditOutlined from '@mui/icons-material/EditOutlined';
import PrintOutlined from '@mui/icons-material/PrintOutlined';
import {
  printProductionOrderTicket,
  printProductionTicket,
  ticketStatus,
} from './productionTicket';
import {
  Alert,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  MenuItem,
  IconButton,
  Tooltip,
  Tab,
  Tabs,
  TextField,
} from '@mui/material';
import {
  api,
  dateTime,
  Empty,
  PageTitle,
  ResourceState,
  useResource,
  sectorLabels,
  allowedZones,
  roleLabels,
  type Sector,
  type User,
} from '@9julio/ui';

type ProductionOrder = {
  _id: string;
  sector: Sector;
  customerName: string;
  product: string;
  description: string;
  quantity: number;
  unit?: 'unidad' | 'docena' | 'kg';
  status: string;
  sourceRole: User['role'];
  createdAt: string;
  scheduledDate?: string | null;
  history: { status: string; actorName: string; at: string }[];
};
type Summary = {
  date: string;
  sectors: { sector: Sector; pending: number; current: number; completed: number }[];
};
const displayDate = (value: string) =>
  new Intl.DateTimeFormat('es-AR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${value}T12:00:00Z`));
const today = () =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Argentina/Buenos_Aires',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
const labels: Record<string, string> = {
  PENDING: 'Pendiente',
  CONFIRMED: 'Aceptado',
  READY: 'Listo',
  COMPLETED: 'Finalizado',
  CANCELLED: 'Retirado de la lista',
  EDITED: 'Editado',
};
export default function ProductionPage({ user }: { user: User }) {
  const zones = allowedZones(user).filter((zone): zone is Sector => zone in sectorLabels);
  const restricted = zones.length === 1;
  const [sector, setSector] = useState<Sector | ''>(restricted ? zones[0] : '');
  const [formSector, setFormSector] = useState<Sector>(zones[0] || 'CUADRA');
  const summary = useResource<Summary>('/production-orders/summary');
  const [view, setView] = useState('active');
  const [page, setPage] = useState(1);
  const resource = useResource<ProductionOrder[]>(
    `/production-orders?${sector ? `sector=${sector}&` : ''}view=${view}&page=${page}`,
  );
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<ProductionOrder | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [ticketLoading, setTicketLoading] = useState(false);
  const [ticket, setTicket] = useState<{
    sector: Sector;
    date: string;
    orders: ProductionOrder[];
  } | null>(null);
  const [ticketError, setTicketError] = useState('');
  async function prepareTicket(target: Sector) {
    setTicketLoading(true);
    setError('');
    setTicketError('');
    try {
      // Read today's business date again in case the panel stayed open overnight.
      const current = await api<Summary>('/production-orders/summary');
      const orders = new Map<string, ProductionOrder>();
      let nextPage = 1;
      let batch: ProductionOrder[];
      do {
        batch = await api<ProductionOrder[]>(
          `/production-orders?sector=${target}&view=active&scheduledDate=${current.date}&page=${nextPage++}`,
        );
        batch.forEach((order) => orders.set(order._id, order));
      } while (batch.length === 50);
      setTicket({ sector: target, date: current.date, orders: [...orders.values()] });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setTicketLoading(false);
    }
  }
  async function reload() {
    await Promise.all([resource.reload(), summary.reload()]);
  }
  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.currentTarget));
    setBusy(true);
    setError('');
    try {
      await api(`/production-orders${editing ? `/${editing._id}` : ''}`, {
        method: editing ? 'PATCH' : 'POST',
        body: {
          ...data,
          sector: formSector,
          quantity: Number(data.quantity),
          scheduledDate: data.scheduledDate || null,
        },
      });
      setOpen(false);
      await reload();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function change(order: ProductionOrder, status: string) {
    setBusy(true);
    setError('');
    try {
      await api(`/production-orders/${order._id}/status`, { method: 'PATCH', body: { status } });
      await reload();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <PageTitle
        eyebrow="PRODUCCIÓN"
        title={sector ? `Pedidos de ${sectorLabels[sector]}` : 'Pedidos de todos los sectores'}
        description="Consultá todos los pedidos activos y el historial de cada sector, sin límite de fecha."
        action={
          <div className="production-header-actions">
            <Tooltip title="Actualizar pedidos">
              <span>
                <IconButton
                  className="production-refresh"
                  aria-label="Actualizar pedidos"
                  disabled={busy || resource.loading || summary.loading}
                  onClick={() => reload()}
                >
                  <Refresh />
                </IconButton>
              </span>
            </Tooltip>
            <Button
              startIcon={<Add />}
              disabled={zones.length === 0}
              variant="contained"
              onClick={() => {
                setEditing(null);
                setFormSector(sector || zones[0] || 'CUADRA');
                setError('');
                setOpen(true);
              }}
            >
              Agregar pedido
            </Button>
          </div>
        }
      />
      <ResourceState loading={summary.loading} error={summary.error} retry={summary.reload} />
      {summary.data && (
        <section className="production-summary" aria-label="Resumen de pedidos por sector">
          {summary.data.sectors.map((item) => (
            <article
              key={item.sector}
              className={`production-summary-card${sector === item.sector ? ' is-selected' : ''}`}
            >
              <div className="production-summary-heading">
                <h2>{sectorLabels[item.sector]}</h2>
                {!restricted && (
                  <Button
                    size="small"
                    onClick={() => {
                      setSector(item.sector);
                      setPage(1);
                    }}
                  >
                    Ver sector
                  </Button>
                )}
              </div>
              <dl>
                <div className="summary-pending">
                  <dt>Pendientes</dt>
                  <dd>{item.pending}</dd>
                  <small>Todos los activos</small>
                </div>
                <div className="summary-current">
                  <dt>Actuales</dt>
                  <dd>{item.current}</dd>
                  <small>Activos para hoy</small>
                </div>
                <div className="summary-completed">
                  <dt>Finalizados</dt>
                  <dd>{item.completed}</dd>
                  <small>Total histórico</small>
                </div>
              </dl>
              <Button
                startIcon={<PrintOutlined />}
                size="small"
                disabled={ticketLoading}
                aria-label={`Imprimir pedidos de hoy de ${sectorLabels[item.sector]}`}
                onClick={() => prepareTicket(item.sector)}
              >
                {ticketLoading ? 'Preparando listado…' : 'Imprimir pedidos de hoy'}
              </Button>
            </article>
          ))}
        </section>
      )}
      <p className="production-summary-note">
        Los actuales están incluidos en los pendientes. Los retirados no se cuentan. Resumen
        general, independiente de los filtros del listado.
      </p>
      <div className="production-filters">
        {!restricted && (
          <TextField
            select
            label="Filtrar por sector"
            className="production-sector-filter"
            value={sector}
            onChange={(e) => {
              setSector(e.target.value as Sector | '');
              setPage(1);
            }}
          >
            <MenuItem value="">Todos los sectores</MenuItem>
            {Object.entries(sectorLabels)
              .filter(([key]) => zones.includes(key as Sector))
              .map(([key, label]) => (
                <MenuItem key={key} value={key}>
                  {label}
                </MenuItem>
              ))}
          </TextField>
        )}
      </div>
      <Tabs
        value={view}
        onChange={(_, value) => {
          setView(value);
          setPage(1);
        }}
      >
        <Tab value="active" label="Pedidos activos" />
        <Tab value="history" label="Historial" />
      </Tabs>
      {error && !open && <Alert severity="error">{error}</Alert>}
      <ResourceState loading={resource.loading} error={resource.error} retry={resource.reload} />
      <div className="order-grid">
        {resource.data?.map((order) => (
          <article
            key={order._id}
            className={`surface order-card production-card production-status-${order.status.toLowerCase()}`}
          >
            <div className="production-tags">
              <Chip className="production-sector-tag" label={sectorLabels[order.sector]} />
              <Chip className="production-status-tag" label={labels[order.status]} />
            </div>
            <div className="production-schedule">
              <span>FECHA PROGRAMADA</span>
              <strong>
                {order.scheduledDate ? displayDate(order.scheduledDate) : 'Sin fecha programada'}
              </strong>
            </div>
            <h3 className="production-product">
              <span className="production-quantity">
                {order.quantity.toLocaleString('es-AR')} {order.unit || 'unidad'} ×
              </span>{' '}
              {order.product}
            </h3>
            {order.customerName && (
              <div className="production-customer">
                <span>CLIENTE</span>
                <strong>{order.customerName}</strong>
              </div>
            )}
            <div className="production-meta">
              <strong>Desde {roleLabels[order.sourceRole] || 'Equipo'}</strong>
              <time>{dateTime(order.createdAt)}</time>
            </div>
            <p className="production-description">{order.description}</p>
            <div className="production-actions">
              <Button
                variant="outlined"
                startIcon={<PrintOutlined />}
                aria-label={`Imprimir pedido de ${order.product}`}
                disabled={busy}
                onClick={() => {
                  setError('');
                  try {
                    printProductionOrderTicket(sectorLabels[order.sector], order);
                  } catch (e) {
                    setError((e as Error).message);
                  }
                }}
              >
                Imprimir pedido
              </Button>
            </div>
            {view === 'active' && (
              <div className="production-actions">
                <Button
                  variant="outlined"
                  startIcon={<EditOutlined />}
                  disabled={busy}
                  onClick={() => {
                    setEditing(order);
                    setFormSector(order.sector);
                    setError('');
                    setOpen(true);
                  }}
                >
                  Editar
                </Button>
                {order.status === 'PENDING' && (
                  <Button
                    variant="contained"
                    disabled={busy}
                    onClick={() => change(order, 'CONFIRMED')}
                  >
                    Aceptar
                  </Button>
                )}
                {['PENDING', 'CONFIRMED'].includes(order.status) && (
                  <Button
                    variant="contained"
                    color="success"
                    startIcon={<CheckCircleOutline />}
                    disabled={busy}
                    onClick={() => change(order, 'READY')}
                  >
                    Marcar como listo
                  </Button>
                )}
                {order.status === 'READY' && (
                  <Button
                    variant="contained"
                    color="success"
                    disabled={busy}
                    onClick={() => change(order, 'COMPLETED')}
                  >
                    Finalizar
                  </Button>
                )}
                <Button
                  variant="outlined"
                  disabled={busy}
                  color="warning"
                  onClick={() => change(order, 'CANCELLED')}
                >
                  Retirar de la lista
                </Button>
              </div>
            )}
            <details className="production-history">
              <summary>Ver movimientos</summary>
              {order.history.map((event, i) => (
                <p key={i}>
                  {labels[event.status]} · {event.actorName} · {dateTime(event.at)}
                </p>
              ))}
            </details>
          </article>
        ))}
      </div>
      {!resource.loading && !resource.error && !resource.data?.length && (
        <Empty>No hay pedidos en esta lista.</Empty>
      )}
      <div>
        <Button disabled={page === 1 || resource.loading} onClick={() => setPage(page - 1)}>
          Anterior
        </Button>
        <span>Página {page}</span>
        <Button
          disabled={resource.loading || resource.data?.length !== 50}
          onClick={() => setPage(page + 1)}
        >
          Siguiente
        </Button>
      </div>
      <Dialog open={open} onClose={() => !busy && setOpen(false)} fullWidth maxWidth="sm">
        <form onSubmit={save}>
          <DialogTitle>
            {editing ? 'Editar pedido' : 'Agregar pedido'} · {sectorLabels[formSector]}
          </DialogTitle>
          <DialogContent className="form-stack">
            {!restricted && !editing && (
              <TextField
                select
                label="Sector del pedido"
                value={formSector}
                onChange={(e) => setFormSector(e.target.value as Sector)}
              >
                {Object.entries(sectorLabels)
                  .filter(([key]) => zones.includes(key as Sector))
                  .map(([key, label]) => (
                    <MenuItem key={key} value={key}>
                      {label}
                    </MenuItem>
                  ))}
              </TextField>
            )}
            <TextField
              label="Nombre del cliente (opcional)"
              name="customerName"
              defaultValue={editing?.customerName || ''}
              inputProps={{ maxLength: 100 }}
            />
            {open && (
              <ProductionProductFields
                initialDate={editing ? editing.scheduledDate || '' : summary.data?.date || today()}
                initialProduct={editing?.product}
                initialUnit={editing?.unit}
              />
            )}
            <TextField
              label="Cantidad"
              name="quantity"
              type="number"
              defaultValue={editing?.quantity || 1}
              required
              inputProps={{ min: 0.01, max: 10000, step: 0.01 }}
            />
            <TextField
              label="Descripción e indicaciones"
              name="description"
              defaultValue={editing?.description || ''}
              multiline
              minRows={3}
              inputProps={{ maxLength: 2000 }}
              helperText="Indicá variedades, decoración o detalles de preparación."
            />
            {error && <Alert severity="error">{error}</Alert>}
          </DialogContent>
          <DialogActions>
            <Button disabled={busy} onClick={() => setOpen(false)}>
              Cancelar
            </Button>
            <Button type="submit" variant="contained" disabled={busy}>
              Guardar pedido
            </Button>
          </DialogActions>
        </form>
      </Dialog>
      <Dialog open={!!ticket} onClose={() => setTicket(null)} fullWidth maxWidth="sm">
        <DialogTitle>Pedidos de hoy · {ticket && sectorLabels[ticket.sector]}</DialogTitle>
        <DialogContent dividers>
          {ticket && (
            <>
              <p>
                {displayDate(ticket.date)} · {ticket.orders.length} pedidos activos
              </p>
              <p>Incluye pendientes, aceptados y listos programados para hoy.</p>
              {ticketError && <Alert severity="error">{ticketError}</Alert>}
              {!ticket.orders.length && (
                <Alert severity="info">No hay pedidos pendientes para hoy en este sector.</Alert>
              )}
              {ticket.orders.map((order) => (
                <article
                  key={order._id}
                  style={{
                    borderTop: '1px dashed #999',
                    padding: '12px 0',
                    overflowWrap: 'anywhere',
                  }}
                >
                  <strong>
                    {order.quantity.toLocaleString('es-AR')} {order.unit || 'unidad'} ×{' '}
                    {order.product}
                  </strong>
                  <div>{ticketStatus[order.status]}</div>
                  {order.customerName && <div>Cliente: {order.customerName}</div>}
                  {order.description && (
                    <p style={{ whiteSpace: 'pre-wrap' }}>{order.description}</p>
                  )}
                </article>
              ))}
            </>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setTicket(null)}>Cerrar</Button>
          <Button
            variant="contained"
            startIcon={<PrintOutlined />}
            disabled={!ticket?.orders.length}
            onClick={() => {
              if (!ticket) return;
              setTicketError('');
              try {
                printProductionTicket(
                  sectorLabels[ticket.sector],
                  ticket.date.split('-').reverse().join('/'),
                  ticket.orders,
                );
              } catch (e) {
                setTicketError((e as Error).message);
              }
            }}
          >
            Imprimir
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
