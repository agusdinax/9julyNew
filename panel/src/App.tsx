import { lazy, Suspense, useEffect, useState } from 'react';
import { NavLink, Navigate, Route, Routes } from 'react-router-dom';
import { Alert, Button, TextField, CircularProgress } from '@mui/material';
import AssessmentOutlined from '@mui/icons-material/AssessmentOutlined';
import GridViewOutlined from '@mui/icons-material/GridViewOutlined';
import PointOfSaleOutlined from '@mui/icons-material/PointOfSaleOutlined';
import SellOutlined from '@mui/icons-material/SellOutlined';
import ShoppingBagOutlined from '@mui/icons-material/ShoppingBagOutlined';
import SettingsOutlined from '@mui/icons-material/SettingsOutlined';
import PeopleOutline from '@mui/icons-material/PeopleOutline';
import Logout from '@mui/icons-material/Logout';
import OpenInNew from '@mui/icons-material/OpenInNew';
import ReceiptLongOutlined from '@mui/icons-material/ReceiptLongOutlined';
import { api, Brand, setCsrf, roleLabels, sectorLabels, type User } from '@9julio/ui';
const SupplierOrdersPage = lazy(() => import('./modules/SupplierOrdersPage'));
const ProductionPage = lazy(() => import('./modules/ProductionPage'));
const ReportsPage = lazy(() => import('./modules/ReportsPage'));
const CashPage = lazy(() => import('./modules/CashPage'));
const ProductsPage = lazy(() => import('./modules/ProductsPage'));
const OrdersPage = lazy(() => import('./modules/OrdersPage'));
const SettingsPage = lazy(() => import('./modules/SettingsPage'));
const UsersPage = lazy(() => import('./modules/UsersPage'));
const Dashboard = lazy(() => import('./modules/Dashboard'));
const AuditPage = lazy(() => import('./modules/AuditPage'));
export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api<{ user: User; csrfToken: string }>('/auth/me')
      .then((r) => {
        setUser(r.user);
        setCsrf(r.csrfToken);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);
  async function login(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    const data = new FormData(event.currentTarget);
    try {
      const result = await api<{ user: User; csrfToken: string }>('/auth/login', {
        method: 'POST',
        body: Object.fromEntries(data),
      });
      setUser(result.user);
      setCsrf(result.csrfToken);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function logout() {
    setBusy(true);
    setError('');
    try {
      await api('/auth/logout', { method: 'POST' });
      setUser(null);
      setCsrf('');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  if (loading)
    return (
      <div className="full-loading">
        <CircularProgress aria-label="Verificando sesión" />
      </div>
    );
  if (!user)
    return (
      <div className="login-layout">
        <div className="login-story">
          <Brand />
          <span className="eyebrow">EL TRABAJO DETRÁS DE CADA ENCUENTRO</span>
          <h1>
            Un buen día
            <br />
            empieza acá.
          </h1>
          <p>Todo lo que necesitás para acompañar el ritmo de tu panadería.</p>
          <span className="login-flower">✳</span>
          <small>9 DE JULIO · ESPACIO DE GESTIÓN</small>
        </div>
        <div className="login-content">
          <form onSubmit={login}>
            <span className="eyebrow">BIENVENIDO AL EQUIPO</span>
            <h2>Ingresá a tu panel</h2>
            <p>Usá tu cuenta para empezar la jornada.</p>
            <TextField label="Email" name="email" type="email" autoComplete="username" required />
            <TextField
              label="Contraseña"
              name="password"
              type="password"
              autoComplete="current-password"
              required
            />
            {error && <Alert severity="error">{error}</Alert>}
            <Button type="submit" variant="contained" disabled={busy}>
              {busy ? 'Ingresando…' : 'Ingresar'}
            </Button>
            <small>¿No tenés acceso? Pedile una cuenta al administrador.</small>
          </form>
        </div>
      </div>
    );
  const admin = user.role === 'ADMIN';
  const production = user.role in sectorLabels;
  const productionNav = {
    to: '/produccion',
    label: 'Pedidos por sector',
    icon: <ShoppingBagOutlined />,
  };
  const supplierNav = {
    to: '/proveedores',
    label: 'Pedidos a proveedores',
    icon: <ReceiptLongOutlined />,
  };
  const nav = production
    ? [productionNav, supplierNav]
    : [
        productionNav,
        supplierNav,
        { to: '/', label: 'Resumen', icon: <GridViewOutlined /> },
        { to: '/caja', label: 'Caja del día', icon: <PointOfSaleOutlined /> },
        { to: '/precios', label: 'Productos y precios', icon: <SellOutlined /> },
        {
          to: '/pedidos',
          label: admin ? 'Pedidos y consultas' : 'Pedidos del día',
          icon: <ShoppingBagOutlined />,
        },
        ...(admin
          ? [
              { to: '/reportes', label: 'Reportes y gastos', icon: <AssessmentOutlined /> },
              { to: '/configuracion', label: 'Mi sitio web', icon: <SettingsOutlined /> },
              { to: '/usuarios', label: 'Equipo', icon: <PeopleOutline /> },
              { to: '/auditoria', label: 'Actividad', icon: <ReceiptLongOutlined /> },
            ]
          : []),
      ];
  return (
    <div className="panel-layout">
      <aside className="sidebar">
        <NavLink to="/" className="sidebar-brand">
          <Brand />
        </NavLink>
        <span className="sidebar-caption">TU PANADERÍA, EN ORDEN</span>
        <nav aria-label="Panel">
          {nav.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.to === '/'}>
              {n.icon}
              <span>{n.label}</span>
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <a
            href={
              import.meta.env.VITE_STOREFRONT_URL ||
              (import.meta.env.DEV ? `http://${window.location.hostname}:5173` : '/')
            }
            target="_blank"
            rel="noopener noreferrer"
          >
            <OpenInNew fontSize="small" /> Ver sitio web
          </a>
          <div className="user-card">
            <span className="avatar">{user.name[0]}</span>
            <div>
              <strong>{user.name}</strong>
              <small>{roleLabels[user.role]}</small>
            </div>
            <button aria-label="Cerrar sesión" onClick={logout} disabled={busy}>
              <Logout fontSize="small" />
            </button>
          </div>
        </div>
      </aside>
      <div className="panel-body">
        <header className="topbar">
          <Button className="mobile-logout" onClick={logout} disabled={busy}>
            Salir
          </Button>
          <span>
            9 de Julio <span className="muted">/ Gestión del comercio</span>
          </span>
          <span className="today">
            {new Intl.DateTimeFormat('es-AR', {
              weekday: 'long',
              day: 'numeric',
              month: 'long',
              timeZone: 'America/Argentina/Buenos_Aires',
            }).format(new Date())}
          </span>
        </header>
        <main className="panel-main">
          {error && (
            <Alert severity="error" onClose={() => setError('')}>
              {error}
            </Alert>
          )}
          <Suspense
            fallback={
              <div className="loading">
                <CircularProgress aria-label="Cargando sección" />
              </div>
            }
          >
            <Routes>
              <Route path="/proveedores" element={<SupplierOrdersPage user={user} />} />
              <Route path="/produccion" element={<ProductionPage user={user} />} />
              {production ? (
                <Route path="/" element={<Navigate to="/produccion" replace />} />
              ) : (
                <>
                  <Route path="/" element={<Dashboard user={user} />} />
                  <Route path="/caja" element={<CashPage user={user} />} />
                  <Route path="/precios" element={<ProductsPage admin={admin} />} />
                  <Route path="/pedidos" element={<OrdersPage admin={admin} />} />
                </>
              )}
              {admin && (
                <>
                  <Route path="/reportes" element={<ReportsPage />} />
                  <Route path="/configuracion" element={<SettingsPage />} />
                  <Route path="/usuarios" element={<UsersPage currentId={user._id} />} />
                  <Route path="/auditoria" element={<AuditPage />} />
                </>
              )}
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </main>
        <div className="panel-footer">
          9 DE JULIO <span>Hecho para acompañar tu día.</span>
        </div>
      </div>
    </div>
  );
}
