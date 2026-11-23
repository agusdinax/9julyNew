import { useTimedNotice } from './useTimedNotice';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Alert, Button, Chip, IconButton } from '@mui/material';
import Refresh from '@mui/icons-material/Refresh';
import PointOfSaleOutlined from '@mui/icons-material/PointOfSaleOutlined';
import {
  PageTitle,
  useResource,
  ResourceState,
  money,
  dateTime,
  type User,
  type CashState,
  type Order,
} from '@9julio/ui';
import TodayMenuSummary from './TodayMenuSummary';
import OrderBoard from './OrderBoard';
import ExpenseDialog from './ExpenseDialog';
export default function Dashboard({ user }: { user: User }) {
  const admin = user.role === 'ADMIN';
  const cash = useResource<CashState>('/cash/current');
  const orders = useResource<Order[]>('/orders?pendingToday=1');
  const [showOrders, setShowOrders] = useState(
    () => localStorage.getItem('dashboard.showOrders') !== 'false',
  );
  const [expenseOpen, setExpenseOpen] = useState(false);
  const [notice, setNotice] = useTimedNotice<string>('');
  async function refresh() {
    await Promise.all([cash.reload(), orders.reload()]);
  }
  function toggleOrders() {
    setShowOrders((value) => {
      localStorage.setItem('dashboard.showOrders', String(!value));
      return !value;
    });
  }
  return (
    <>
      <PageTitle
        eyebrow="CADA DÍA CUENTA"
        title={'Hola, ' + user.name.split(' ')[0] + '.'}
        description="Pedidos y operaciones del día, a mano."
        action={
          <div className="actions">
            <IconButton
              aria-label="Actualizar resumen"
              disabled={cash.loading || orders.loading}
              onClick={refresh}
            >
              <Refresh />
            </IconButton>
            <Button
              component={Link}
              to="/caja"
              variant="contained"
              startIcon={<PointOfSaleOutlined />}
            >
              Ir a la caja
            </Button>
          </div>
        }
      />
      <TodayMenuSummary />
      <section className="dashboard-orders">
        <div className="surface-heading">
          <div>
            <h2>
              Pedidos pendientes del día <Chip size="small" label={orders.data?.length || 0} />
            </h2>
            <span className="muted">
              Recibidos, confirmados y listos para retirar · horario de Argentina
            </span>
          </div>
          <Button aria-expanded={showOrders} aria-controls="pending-orders" onClick={toggleOrders}>
            {showOrders ? 'Ocultar pedidos' : 'Ver pedidos'}
          </Button>
        </div>
        <ResourceState loading={orders.loading} error={orders.error} retry={orders.reload} />
        {showOrders && (
          <div id="pending-orders">
            <OrderBoard orders={orders.data || []} reload={refresh} />
          </div>
        )}
      </section>
      {notice && (
        <Alert severity="success" onClose={() => setNotice('')}>
          {notice}
        </Alert>
      )}
      <ResourceState loading={cash.loading} error={cash.error} retry={cash.reload} />
      <div className="cash-status-bar">
        <div>
          <span className="eyebrow">ESTADO DE LA CAJA</span>
          <strong>
            {cash.loading
              ? 'Consultando…'
              : cash.error
                ? 'No disponible'
                : cash.data?.session
                  ? 'Abierta'
                  : 'Cerrada'}
          </strong>
        </div>
        <Button
          variant="outlined"
          disabled={!cash.data?.session || cash.loading || !!cash.error}
          onClick={() => setExpenseOpen(true)}
        >
          Registrar gasto
        </Button>
      </div>
      {admin && (
        <>
          <div className="dashboard-banner">
            <div>
              <span className="eyebrow">TU JORNADA</span>
              <h2>
                {cash.data?.session
                  ? 'Todo listo para seguir vendiendo.'
                  : 'Un nuevo día, algo rico por hacer.'}
              </h2>
              <p>
                {cash.data?.session
                  ? 'Caja abierta desde ' +
                    dateTime(cash.data.session.openedAt) +
                    '. Los importes corresponden a este turno.'
                  : 'Abrí la caja con el fondo inicial para comenzar.'}
              </p>
            </div>
            <span className="banner-art" aria-hidden="true">
              ✳
            </span>
          </div>
          <div className="stats-grid">
            <div className="stat">
              <span>Ventas del turno</span>
              <strong>{money(cash.data?.summary?.totalCents || 0)}</strong>
              <small>{cash.data?.summary?.count || 0} operaciones</small>
            </div>
            <div className="stat">
              <span>Efectivo esperado</span>
              <strong>{money(cash.data?.summary?.expectedCents || 0)}</strong>
              <small>Fondo + ventas − gastos en efectivo</small>
            </div>
            <div className="stat">
              <span>Gastos del turno</span>
              <strong>{money(cash.data?.summary?.expenseTotalCents || 0)}</strong>
              <small>Todos los medios de pago</small>
            </div>
            <div className="stat">
              <span>Pedidos pendientes</span>
              <strong>{orders.data?.length || 0}</strong>
              <small>Del día de hoy</small>
            </div>
          </div>
        </>
      )}
      {expenseOpen && (
        <ExpenseDialog
          onClose={() => setExpenseOpen(false)}
          onSaved={() => {
            setNotice('Gasto registrado correctamente.');
            void cash.reload();
          }}
        />
      )}
    </>
  );
}
