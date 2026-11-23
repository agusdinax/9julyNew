export { TodayMenu } from './TodayMenu';

import { useEffect, useState, useCallback, useRef, type ReactNode } from 'react';

export * from './menu';

import {
  Alert,
  Button,
  CircularProgress,
  ThemeProvider,
  createTheme,
  CssBaseline,
} from '@mui/material';

export type Product = {
  _id: string;

  name: string;

  description: string;

  category: string;

  priceCents: number;

  unit: 'unidad' | 'docena' | 'kg';

  active: boolean;

  webVisible?: boolean;

  featured: boolean;

  images?: string[];
};

export type StoreSettings = {
  businessName: string;

  tagline: string;

  description: string;

  address: string;

  hours: string;

  phone: string;

  whatsapp: string;

  announcement: string;
};

export const sectorLabels = {
  COCINA: 'Cocina',

  CUADRA: 'Cuadra',

  PASTELERIA: 'Pastelería',

  SANDWICHERIA: 'Sandwichería',
};

export type Sector = keyof typeof sectorLabels;

export const roleLabels: Record<string, string> = {
  ADMIN: 'Administración',
  MOSTRADOR: 'Mostrador',
  ...sectorLabels,
};

export type AccessRole = {
  _id: string;
  name: string;
  permissions: string[];
  zones: string[];
  locked?: boolean;
};

export type User = {
  _id: string;

  name: string;

  email?: string;

  username?: string;

  role: string;
  roleName?: string;

  active: boolean;

  permissions?: string[];

  zones?: (keyof typeof roleLabels)[];
};

export const accessLabels = {
  production: 'Pedidos por sector',
  suppliers: 'Pedidos a proveedores',
  menu: 'Menú del día',
  cash: 'Operar caja (sin detalle ni totales)',
  products: 'Consultar productos y precios',
  orders: 'Pedidos del día',
};

export function defaultPermissions(role: User['role']): string[] {
  return ['ADMIN', 'MOSTRADOR'].includes(role)
    ? Object.keys(accessLabels)
    : ['production', 'suppliers', ...(role === 'COCINA' ? ['menu'] : [])];
}

export const canAccess = (user: User, section: string) =>
  user.role === 'ADMIN' || (user.permissions ?? defaultPermissions(user.role)).includes(section);

export const allowedZones = (user: User): User['role'][] =>
  user.role === 'ADMIN'
    ? (Object.keys(roleLabels) as User['role'][])
    : (user.zones ??
      (user.role === 'MOSTRADOR' ? (Object.keys(roleLabels) as User['role'][]) : [user.role]));

export type Line = {
  productId: string;

  name: string;

  unit: string;

  quantity: number;

  priceCents: number;

  totalCents: number;
};

export type Order = {
  _id: string;

  customerName: string;

  phone: string;

  note: string;

  items: Line[];

  totalCents: number;

  status: string;

  paid: boolean;

  createdAt: string;
};

export type Sale = {
  createdBy?: string | { _id: string; name: string } | null;
  salesChannel?: 'LOCAL' | 'PEDIDOS_YA';
  subtotalCents?: number;
  discountPercent?: number;
  discountCents?: number;
  _id: string;

  items: Line[];

  totalCents: number;

  paymentMethod: string;

  createdAt: string;

  description?: string;

  revision?: number;
};

export type CashReceipt = {
  cashId: string;
  businessDate: string;
  openedAt: string;
  closedAt: string;
  operator: string;
  timezone: string;
  openingCents: number;
  countedCents: number;
  expectedCents: number;
  differenceCents: number;
  salesTotalCents: number;
  salesCount: number;
  expenseTotalCents: number;
  cashExpenseCents: number;
  note: string;
  payments: Record<string, number>;
  topProducts: { name: string; unit: string; quantity: number }[];
  expenses: { description: string; paymentMethod: string; amountCents: number }[];
};

export type Cash = {
  closingReceipt?: CashReceipt;
  _id: string;

  openedBy: string;

  businessDate: string;

  openingCents: number;

  countedCents: number;

  expectedCents: number;

  differenceCents: number;

  salesTotalCents: number;

  cashSalesCents: number;

  cardSalesCents: number;

  transferSalesCents: number;

  salesCount: number;

  expenseTotalCents?: number;

  openedAt: string;

  closedAt: string;

  note: string;
};

export type CashState = {
  session: (Pick<Cash, '_id' | 'businessDate' | 'openedAt'> & Partial<Cash>) | null;

  sales?: Sale[];

  expenses?: Expense[];

  summary?: {
    CASH: number;

    CARD: number;

    TRANSFER: number;

    totalCents: number;

    expectedCents: number;

    count: number;

    expensesByMethod: Record<string, number>;

    expenseTotalCents: number;
  };
};

export type Expense = {
  revision?: number;
  _id: string;

  cashSessionId: string;

  amountCents: number;

  description: string;

  category: string;

  businessDate?: string;

  reportDate?: string;

  paymentMethod: string;

  createdAt: string;

  createdBy: { _id: string; name: string } | null;
};

export const money = (cents: number) =>
  new Intl.NumberFormat('es-AR', {
    style: 'currency',

    currency: 'ARS',

    maximumFractionDigits: 2,
  }).format(cents / 100);

export const dateTime = (date: string) =>
  new Intl.DateTimeFormat('es-AR', {
    dateStyle: 'short',

    timeStyle: 'short',

    timeZone: 'America/Argentina/Buenos_Aires',
  }).format(new Date(date));

export function toCents(value: string) {
  const n = Number(value.replace(',', '.'));

  if (!Number.isFinite(n) || n < 0) throw new Error('Ingresá un importe válido');

  return Math.round(n * 100);
}

let csrfToken = '';

export function setCsrf(token: string) {
  csrfToken = token;
}

export async function api<T>(
  path: string,

  options: { method?: string; body?: unknown } = {},
): Promise<T> {
  const response = await fetch(`/api${path}`, {
    method: options.method || 'GET',

    credentials: 'include',

    headers: {
      'Content-Type': 'application/json',

      ...(csrfToken ? { 'X-CSRF-Token': csrfToken } : {}),
    },

    ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
  });

  const result = await response

    .json()

    .catch(() => ({ message: 'El servidor devolvió una respuesta inválida' }));

  if (!response.ok) throw new Error(result.message || 'No se pudo completar la operación');

  return result;
}

export function useResource<T>(path: string, enabled = true) {
  const request = useRef(0);

  const [data, setData] = useState<T | null>(null);

  const [error, setError] = useState('');

  const [loading, setLoading] = useState(true);

  const reload = useCallback(async () => {
    const current = ++request.current;

    if (!enabled) {
      setData(null);

      setLoading(false);

      return;
    }

    setLoading(true);

    setData(null);

    setError('');

    try {
      const result = await api<T>(path);

      if (current === request.current) setData(result);
    } catch (e) {
      if (current === request.current) setError((e as Error).message);
    } finally {
      if (current === request.current) setLoading(false);
    }
  }, [path, enabled]);

  useEffect(() => {
    void reload();

    return () => {
      request.current++;
    };
  }, [reload]);

  return { data, error, loading, reload };
}

export function ResourceState({
  loading,

  error,

  retry,
}: {
  loading: boolean;

  error: string;

  retry: () => void;
}) {
  return (
    <>
      {loading && (
        <div className="loading">
          <CircularProgress size={24} aria-label="Cargando" />
        </div>
      )}

      {error && (
        <Alert
          severity="error"

          action={
            <Button color="inherit" onClick={retry}>
              Reintentar
            </Button>
          }
        >
          {error}
        </Alert>
      )}
    </>
  );
}

export const theme = createTheme({
  palette: {
    primary: { main: '#8B013F' },

    secondary: { main: '#996b3d' },

    background: { default: '#faf8f5', paper: '#fff' },

    text: { primary: '#30272a', secondary: '#776b70' },
  },

  typography: {
    fontFamily: '"Segoe UI", system-ui, sans-serif',

    button: { textTransform: 'none', fontWeight: 650 },
  },

  shape: { borderRadius: 12 },

  components: {
    MuiButton: {
      defaultProps: { disableElevation: true },

      styleOverrides: { root: { borderRadius: 8, padding: '10px 20px' } },
    },

    MuiTextField: { defaultProps: { size: 'small', fullWidth: true } },

    MuiPaper: { styleOverrides: { root: { backgroundImage: 'none' } } },
  },
});

export function AppTheme({ children }: { children: ReactNode }) {
  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />

      {children}
    </ThemeProvider>
  );
}

export function Brand({ small = false }: { small?: boolean }) {
  return (
    <img
      className={small ? 'brand small' : 'brand'}

      src="/logo.png"

      alt="9 de Julio · Confitería y Panadería"
    />
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>;
}

export function PageTitle({
  eyebrow,

  title,

  description,

  action,
}: {
  eyebrow: string;

  title: string;

  description?: string;

  action?: ReactNode;
}) {
  return (
    <header className="page-title">
      <div>
        <span className="eyebrow">{eyebrow}</span>

        <h1>{title}</h1>

        {description && <p>{description}</p>}
      </div>

      {action}
    </header>
  );
}
