import { useState } from 'react';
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
  Tooltip,
} from '@mui/material';
import Add from '@mui/icons-material/Add';
import Refresh from '@mui/icons-material/Refresh';
import Print from '@mui/icons-material/Print';
import { printSupplierTicket, supplierGroups } from './supplierTicket';
import {
  api,
  dateTime,
  Empty,
  PageTitle,
  ResourceState,
  roleLabels,
  allowedZones,
  useResource,
  type User,
} from '@9julio/ui';

type Role = User['role'];
type SupplierOrder = {
  _id: string;
  sector: Role;
  supplier: string;
  product: string;
  quantity: number;
  unit: string;
  description: string;
  priority: number;
  status: string;
  createdByName: string;
  createdAt: string;
  history: { status: string; actorName: string; at: string }[];
};
type Counts = { pending: number; active: number; urgent: number; completed: number };
type Summary = { totals: Counts; sectors: (Counts & { sector: Role })[] };
const statuses: Record<string, string> = {
  PENDING: 'Pendiente de pedir',
  ORDERED: 'Pedido al proveedor',
  COMPLETED: 'Recibido / realizado',
  CANCELLED: 'Cancelado',
  EDITED: 'Editado',
};
const priorities = ['Normal', 'Necesario', 'Urgente'];
export default function SupplierOrdersPage({ user }: { user: User }) {
  const manager = ['ADMIN', 'MOSTRADOR'].includes(user.role) || !(user.role in roleLabels);
  const zones = allowedZones(user);
  const [sector, setSector] = useState<Role | ''>(zones.length === 1 ? zones[0] : '');
  const [status, setStatus] = useState('PENDING');
  const [priority, setPriority] = useState('');
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<SupplierOrder | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [ticketLoading, setTicketLoading] = useState(false);
  const [ticket, setTicket] = useState<{
    orders: SupplierOrder[];
    date: string;
    sector: string;
  } | null>(null);
  const [ticketError, setTicketError] = useState('');
  async function prepareTicket() {
    setTicketLoading(true);
    setError('');
    setTicketError('');
    try {
      const orders = new Map<string, SupplierOrder>();
      let currentPage = 1;
      let total = 0;
      do {
        const result = await api<{ items: SupplierOrder[]; total: number }>(
          `/supplier-orders?status=PENDING&page=${currentPage}${sector ? `&sector=${sector}` : ''}`,
        );
        total = result.total;
        for (const order of result.items) orders.set(order._id, order);
        currentPage++;
      } while ((currentPage - 1) * 50 < total);
      setTicket({
        orders: [...orders.values()],
        date: new Date().toLocaleDateString('es-AR', {
          timeZone: 'America/Argentina/Buenos_Aires',
        }),
        sector: sector ? roleLabels[sector] : 'Todos los sectores habilitados',
      });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setTicketLoading(false);
    }
  }
  const summary = useResource<Summary>('/supplier-orders/summary');
  const resource = useResource<{ items: SupplierOrder[]; total: number }>(
    `/supplier-orders?status=${status}&page=${page}${sector ? `&sector=${sector}` : ''}${priority !== '' ? `&priority=${priority}` : ''}`,
  );
  async function reload() {
    await Promise.all([resource.reload(), summary.reload()]);
  }
  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.currentTarget));
    setBusy(true);
    setError('');
    try {
      await api(`/supplier-orders${editing ? `/${editing._id}` : ''}`, {
        method: editing ? 'PATCH' : 'POST',
        body: {
          ...data,
          sector: editing?.sector || data.sector,
          quantity: Number(data.quantity),
          priority: Number(data.priority),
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
  async function change(order: SupplierOrder, next: string) {
    setBusy(true);
    setError('');
    try {
      await api(`/supplier-orders/${order._id}/status`, {
        method: 'PATCH',
        body: { status: next },
      });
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
        eyebrow="ABASTECIMIENTO"
        title="Pedidos a proveedores"
        description={
          manager
            ? 'Consolidado de necesidades de todos los sectores. Organizá las compras y registrá su recepción.'
            : 'Cargá las necesidades de tu sector y seguí el estado de cada compra.'
        }
        action={
          <div className="production-header-actions">
            <Tooltip title="Actualizar pedidos">
              <span>
                <IconButton
                  className="production-refresh"
                  aria-label="Actualizar pedidos a proveedores"
                  disabled={busy || resource.loading || summary.loading}
                  onClick={() => reload()}
                >
                  <Refresh />
                </IconButton>
              </span>
            </Tooltip>
            <Button
              variant="contained"
              startIcon={<Add />}
              disabled={zones.length === 0}
              onClick={() => {
                setEditing(null);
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
        <>
          <section className="supplier-totals" aria-label="Totales de pedidos a proveedores">
            <article className="summary-pending">
              <span>Pendientes</span>
              <strong>{summary.data.totals.pending}</strong>
              <small>Por pedir al proveedor</small>
            </article>
            <article className="summary-current">
              <span>Activos</span>
              <strong>{summary.data.totals.active}</strong>
              <small>Pedidos, esperando recepción</small>
            </article>
            <article className="supplier-urgent">
              <span>Urgentes</span>
              <strong>{summary.data.totals.urgent}</strong>
              <small>Pendientes o activos urgentes</small>
            </article>
            <article className="summary-completed">
              <span>Realizados</span>
              <strong>{summary.data.totals.completed}</strong>
              <small>Recibidos · total histórico</small>
            </article>
          </section>
          {manager && (
            <section className="supplier-sectors" aria-label="Consolidado por sector">
              {summary.data.sectors.map((row) => (
                <button
                  type="button"
                  key={row.sector}
                  className={`surface supplier-sector ${sector === row.sector ? 'is-selected' : ''}`}
                  aria-pressed={sector === row.sector}
                  onClick={() => {
                    setSector(sector === row.sector ? '' : row.sector);
                    setStatus('PENDING');
                    setPriority('');
                    setPage(1);
                  }}
                >
                  <strong>{roleLabels[row.sector]}</strong>
                  <span>
                    <b>{row.pending}</b> por pedir · {row.active} en camino
                  </span>
                  <small className={row.urgent ? 'supplier-urgent-text' : ''}>
                    {row.urgent ? `${row.urgent} urgentes` : 'Sin urgencias'}
                  </small>
                </button>
              ))}
            </section>
          )}
          <p className="production-summary-note">
            Los contadores incluyen todos los pedidos de los sectores habilitados, sin depender de
            los filtros. Los urgentes están incluidos en pendientes o activos.
          </p>
        </>
      )}
      <section className="surface supplier-daily">
        <div>
          <span className="supplier-eyebrow">LISTA DE COMPRAS</span>
          <h2>Pedidos a realizar hoy</h2>
          <p>
            Todos los pendientes de {sector ? roleLabels[sector] : 'los sectores habilitados'},
            incluidos los de días anteriores. El ticket incluye todas las prioridades y páginas.
          </p>
        </div>
        <Button
          variant="contained"
          startIcon={<Print />}
          disabled={ticketLoading || busy || zones.length === 0}
          onClick={prepareTicket}
        >
          {ticketLoading ? 'Preparando…' : 'Ver ticket de hoy'}
        </Button>
      </section>
      <div className="production-filters supplier-filters">
        {zones.length > 1 && (
          <TextField
            select
            label="Sector"
            value={sector}
            onChange={(e) => {
              setSector(e.target.value as Role | '');
              setPage(1);
            }}
          >
            <MenuItem value="">Todos los sectores</MenuItem>
            {Object.entries(roleLabels)
              .filter(([key]) => zones.includes(key as Role))
              .map(([key, label]) => (
                <MenuItem key={key} value={key}>
                  {label}
                </MenuItem>
              ))}
          </TextField>
        )}
        <TextField
          select
          label="Estado"
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setPage(1);
          }}
        >
          <MenuItem value="OPEN">Pendientes y activos</MenuItem>
          {Object.entries(statuses)
            .filter(([key]) => key !== 'EDITED')
            .map(([key, label]) => (
              <MenuItem key={key} value={key}>
                {label}
              </MenuItem>
            ))}
        </TextField>
        <TextField
          select
          label="Prioridad"
          value={priority}
          onChange={(e) => {
            setPriority(e.target.value);
            setPage(1);
          }}
        >
          <MenuItem value="">Todas las prioridades</MenuItem>
          {priorities.map((label, i) => (
            <MenuItem key={i} value={String(i)}>
              {label}
            </MenuItem>
          ))}
        </TextField>
      </div>
      {error && !open && <Alert severity="error">{error}</Alert>}
      <ResourceState loading={resource.loading} error={resource.error} retry={resource.reload} />
      {resource.data && (
        <p className="production-summary-note">
          {resource.data.total} pedidos · Ordenados por prioridad, del más urgente al normal.
        </p>
      )}
      <div className="order-grid">
        {resource.data?.items.map((order) => (
          <article
            key={order._id}
            className={`surface order-card production-card production-status-${order.status === 'ORDERED' ? 'confirmed' : order.status.toLowerCase()}`}
          >
            <div className="production-tags">
              <Chip className="production-sector-tag" label={roleLabels[order.sector]} />
              <Chip className="production-status-tag" label={statuses[order.status]} />
              <Chip
                color={
                  order.priority === 2 ? 'error' : order.priority === 1 ? 'warning' : 'default'
                }
                label={priorities[order.priority]}
              />
            </div>
            <h3 className="production-product">
              <span className="production-quantity">
                {order.quantity} {order.unit}
              </span>{' '}
              · {order.product}
            </h3>
            <div className="production-customer">
              <span>PROVEEDOR</span>
              <strong>{order.supplier || 'A definir'}</strong>
            </div>
            <div className="production-meta">
              <strong>Solicitó: {order.createdByName}</strong>
              <time>{dateTime(order.createdAt)}</time>
            </div>
            <p className="production-description">{order.description}</p>
            {['PENDING', 'ORDERED'].includes(order.status) && (
              <div className="production-actions">
                {order.status === 'PENDING' && (
                  <Button
                    variant="outlined"
                    disabled={busy}
                    onClick={() => {
                      setEditing(order);
                      setError('');
                      setOpen(true);
                    }}
                  >
                    Editar
                  </Button>
                )}
                {manager && (
                  <>
                    {order.status === 'PENDING' && (
                      <Button
                        variant="contained"
                        disabled={busy}
                        onClick={() => change(order, 'ORDERED')}
                      >
                        Marcar como pedido
                      </Button>
                    )}
                    {order.status === 'ORDERED' && (
                      <Button
                        variant="contained"
                        color="success"
                        disabled={busy}
                        onClick={() => change(order, 'COMPLETED')}
                      >
                        Marcar recibido / realizado
                      </Button>
                    )}
                    <Button
                      variant="outlined"
                      color="warning"
                      disabled={busy}
                      onClick={() => change(order, 'CANCELLED')}
                    >
                      Cancelar pedido
                    </Button>
                  </>
                )}
              </div>
            )}
            <details className="production-history">
              <summary>Ver movimientos</summary>
              {order.history.map((event, i) => (
                <p key={i}>
                  {statuses[event.status]} · {event.actorName} · {dateTime(event.at)}
                </p>
              ))}
            </details>
          </article>
        ))}
      </div>
      {!resource.loading && !resource.error && !resource.data?.items.length && (
        <Empty>No hay pedidos con estos filtros.</Empty>
      )}
      <div className="supplier-pagination">
        <Button disabled={page === 1 || resource.loading} onClick={() => setPage(page - 1)}>
          Anterior
        </Button>
        <span>Página {page}</span>
        <Button
          disabled={resource.loading || page * 50 >= (resource.data?.total || 0)}
          onClick={() => setPage(page + 1)}
        >
          Siguiente
        </Button>
      </div>
      <Dialog open={!!ticket} onClose={() => setTicket(null)} fullWidth maxWidth="sm">
        <DialogTitle>Ticket de compras · {ticket?.date}</DialogTitle>
        <DialogContent>
          <p>
            {ticket?.sector} · {ticket?.orders.length} solicitudes pendientes
          </p>
          <Alert severity="info">
            Incluye pendientes de días anteriores. Imprimir no cambia su estado.
          </Alert>
          {ticket && !ticket.orders.length && (
            <Empty>No hay compras pendientes para este sector.</Empty>
          )}
          {ticket &&
            supplierGroups(ticket.orders).map(([supplier, orders]) => (
              <section className="supplier-ticket-group" key={supplier}>
                <h3>{supplier}</h3>
                {orders.map((order) => (
                  <article key={order._id}>
                    <strong>
                      {order.quantity.toLocaleString('es-AR')} {order.unit} · {order.product}
                    </strong>
                    <small>
                      {roleLabels[order.sector]} · {priorities[order.priority]}
                    </small>
                    {order.description && <p>{order.description}</p>}
                  </article>
                ))}
              </section>
            ))}
          {ticketError && <Alert severity="error">{ticketError}</Alert>}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setTicket(null)}>Cerrar</Button>
          <Button
            variant="contained"
            startIcon={<Print />}
            disabled={!ticket?.orders.length}
            onClick={() => {
              if (!ticket) return;
              setTicketError('');
              try {
                printSupplierTicket(ticket.orders, ticket.date, ticket.sector);
              } catch (e) {
                setTicketError((e as Error).message);
              }
            }}
          >
            Imprimir ticket
          </Button>
        </DialogActions>
      </Dialog>
      <Dialog open={open} onClose={() => !busy && setOpen(false)} fullWidth maxWidth="sm">
        <form onSubmit={save}>
          <DialogTitle>{editing ? 'Editar solicitud' : 'Agregar pedido a proveedor'}</DialogTitle>
          <DialogContent className="form-stack">
            {!editing && (
              <TextField
                select
                label="Sector solicitante"
                name="sector"
                defaultValue={sector || zones[0] || ''}
              >
                {Object.entries(roleLabels)
                  .filter(([key]) => zones.includes(key as Role))
                  .map(([key, label]) => (
                    <MenuItem key={key} value={key}>
                      {label}
                    </MenuItem>
                  ))}
              </TextField>
            )}
            <TextField
              label="Proveedor"
              name="supplier"
              defaultValue={editing?.supplier || ''}
              inputProps={{ maxLength: 150 }}
              helperText="Podés dejarlo vacío si todavía no está definido."
            />
            <TextField
              label="Producto o insumo"
              name="product"
              defaultValue={editing?.product || ''}
              required
              inputProps={{ minLength: 2, maxLength: 150 }}
            />
            <TextField
              label="Cantidad"
              name="quantity"
              type="number"
              defaultValue={editing?.quantity || 1}
              required
              inputProps={{ min: 0.001, max: 100000, step: 0.001 }}
            />
            <TextField
              label="Unidad"
              name="unit"
              defaultValue={editing?.unit || 'unidades'}
              required
              inputProps={{ maxLength: 40 }}
              helperText="Ej.: kg, litros, bolsas, cajas, unidades."
            />
            <TextField
              select
              label="Prioridad"
              name="priority"
              defaultValue={editing?.priority ?? 0}
            >
              {priorities.map((label, i) => (
                <MenuItem key={i} value={i}>
                  {label}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              label="Detalle y motivo de la necesidad"
              name="description"
              defaultValue={editing?.description || ''}
              multiline
              minRows={3}
              inputProps={{ maxLength: 2000 }}
            />
            {error && <Alert severity="error">{error}</Alert>}
          </DialogContent>
          <DialogActions>
            <Button disabled={busy} onClick={() => setOpen(false)}>
              Cancelar
            </Button>
            <Button type="submit" variant="contained" disabled={busy}>
              Guardar solicitud
            </Button>
          </DialogActions>
        </form>
      </Dialog>
    </>
  );
}
