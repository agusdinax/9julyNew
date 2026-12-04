import { z } from 'zod';
import { productSchema, settingsSchema } from './modules/catalog.js';
import { roles, sectors, accessSections } from './permissions.js';

const str = (maxLength, minLength = 0) => ({
  type: 'string',
  minLength,
  ...(maxLength ? { maxLength } : {}),
});
const bool = { type: 'boolean' };
const integer = (minimum = 0, maximum) => ({
  type: 'integer',
  minimum,
  ...(maximum === undefined ? {} : { maximum }),
});
const enumeration = (values) => ({ type: 'string', enum: values });
const object = (properties, required = Object.keys(properties)) => ({
  type: 'object',
  properties,
  required,
  additionalProperties: false,
});
const array = (items) => ({ type: 'array', items });
const ref = (name) => ({ $ref: `#/components/schemas/${name}` });
const id = { type: 'string', pattern: '^[a-fA-F0-9]{24}$', example: '507f1f77bcf86cd799439011' };
const date = { type: 'string', format: 'date', example: '2026-12-01' };
const cents = {
  ...integer(0, 100000000),
  description: 'Importe entero en centavos ARS.',
  example: 15000,
};
const revision = {
  ...integer(),
  description: 'Revisión leída previamente; si cambió, recargar (409).',
};
const uuid = {
  type: 'string',
  format: 'uuid',
  description: 'Reutilizar solo para reintentar la misma operación, con el mismo cuerpo y usuario.',
};
const unit = enumeration(['unidad', 'docena', 'kg']);
const payment = {
  ...str(),
  pattern: '^(CASH|CARD|TRANSFER|PAY_[a-f0-9-]{36})$',
  example: 'CASH',
  description: 'Código activo obtenido de /payment-methods. Solo CASH afecta el arqueo.',
};
const category = {
  ...str(),
  description: 'Código activo obtenido de /expense-categories.',
  example: 'DAILY',
};
const quantity = {
  type: 'number',
  exclusiveMinimum: 0,
  maximum: 1000,
  description: 'Hasta tres decimales; unidad/docena requieren enteros.',
};
const items = {
  ...array(object({ productId: id, quantity })),
  minItems: 1,
  maxItems: 100,
  description: 'Sin productos repetidos.',
};
const expense = {
  amountCents: { ...cents, minimum: 1 },
  description: str(500, 3),
  category,
  paymentMethod: payment,
};
const contact = {
  customerName: str(100, 2),
  phone: { type: 'string', pattern: '^[+\\d ()-]{8,30}$', example: '+54 11 1234 5678' },
};
const status = object({ status: enumeration(['CONFIRMED', 'READY', 'COMPLETED', 'CANCELLED']) });
const day = object({
  date,
  closed: bool,
  closedLabel: str(40, 1),
  sandwiches: str(240),
  caloric: str(240),
  light: str(240),
});
const menu = {
  revision,
  published: bool,
  days: { ...array(day), minItems: 6, maxItems: 6 },
  vegetarian: str(600),
  salads: str(600),
  notes: str(300),
};
const document = (properties) => ({
  type: 'object',
  properties: { _id: id, ...properties },
  additionalProperties: true,
});
const schemas = {
  Error: object({
    message: { type: 'string', example: 'No se pudo completar la operación' },
    requestId: { type: 'string', format: 'uuid' },
  }),
  Ok: object({ ok: { type: 'boolean', const: true } }),
  ProductInput: z.toJSONSchema(productSchema, { target: 'draft-2020-12' }),
  SettingsInput: z.toJSONSchema(settingsSchema, { target: 'draft-2020-12' }),
  User: document({
    name: str(),
    username: str(),
    email: str(),
    role: str(),
    roleName: str(),
    active: bool,
    permissions: array(enumeration(accessSections)),
    zones: array(enumeration(roles)),
  }),
  Session: object({
    user: ref('User'),
    csrfToken: {
      type: 'string',
      pattern: '^[a-f0-9]{64}$',
      description: 'Enviar en X-CSRF-Token en mutaciones privadas.',
    },
  }),
  Product: document({
    ...z.toJSONSchema(productSchema).properties,
    images: array(id),
    deleted: bool,
  }),
  Settings: document(z.toJSONSchema(settingsSchema).properties),
  Menu: object({ weekStart: date, ...menu }),
  Sale: document({
    items: array(
      document({
        productId: id,
        name: str(),
        unit,
        quantity,
        priceCents: cents,
        totalCents: cents,
      }),
    ),
    cashSessionId: id,
    revision,
    description: str(),
    paymentMethod: payment,
    salesChannel: enumeration(['LOCAL', 'PEDIDOS_YA']),
    subtotalCents: cents,
    discountPercent: { type: 'number' },
    discountCents: cents,
    totalCents: cents,
    createdAt: { type: 'string', format: 'date-time' },
  }),
  Expense: document({
    ...expense,
    revision,
    businessDate: date,
    cashSessionId: id,
    createdAt: { type: 'string', format: 'date-time' },
  }),
  Cash: document({
    status: enumeration(['OPEN', 'CLOSED']),
    businessDate: date,
    openedAt: { type: 'string', format: 'date-time' },
    closedAt: { type: 'string', format: 'date-time' },
    openingCents: cents,
    countedCents: cents,
    expectedCents: cents,
    differenceCents: { type: 'integer' },
    closingReceipt: {
      type: 'object',
      description: 'Instantánea del cierre: pagos, productos más vendidos, gastos y arqueo.',
    },
  }),
  Order: document({
    ...contact,
    note: str(),
    items: array({ type: 'object' }),
    totalCents: cents,
    paid: bool,
    status: enumeration(['PENDING', 'CONFIRMED', 'READY', 'COMPLETED', 'CANCELLED']),
  }),
  Inquiry: document({ ...contact, message: str(), status: enumeration(['NEW', 'RESOLVED']) }),
  ProductionInput: object(
    {
      sector: enumeration(sectors),
      customerName: str(100),
      product: str(650, 2),
      description: str(2000),
      quantity: { type: 'number', exclusiveMinimum: 0, maximum: 10000 },
      unit,
      scheduledDate: { ...date, type: ['string', 'null'] },
    },
    ['sector', 'customerName', 'product', 'description', 'quantity'],
  ),
  SupplierInput: object({
    sector: enumeration(roles),
    supplier: str(150),
    product: str(150, 2),
    quantity: { type: 'number', exclusiveMinimum: 0, maximum: 100000 },
    unit: str(40, 1),
    description: str(2000),
    priority: integer(0, 2),
  }),
  RoleInput: object({
    name: str(80, 2),
    permissions: { ...array(enumeration(accessSections)), maxItems: accessSections.length },
    zones: { ...array(enumeration(roles)), maxItems: roles.length },
  }),
  Payment: object(
    {
      code: str(),
      label: str(),
      active: bool,
      deleted: bool,
      discountEnabled: bool,
      discountPercent: { type: 'number', minimum: 0, maximum: 100 },
      discountPedidosYa: bool,
    },
    ['code', 'label', 'active'],
  ),
  ExpenseCategory: object({ code: str(), label: str(), active: bool, deleted: bool }, [
    'code',
    'label',
    'active',
  ]),
};
schemas.ProductionOrder = document({
  ...schemas.ProductionInput.properties,
  status: enumeration(['PENDING', 'CONFIRMED', 'READY', 'COMPLETED', 'CANCELLED']),
  history: array({ type: 'object' }),
});
schemas.SupplierOrder = document({
  ...schemas.SupplierInput.properties,
  status: enumeration(['PENDING', 'ORDERED', 'COMPLETED', 'CANCELLED']),
  history: array({ type: 'object' }),
});
schemas.Role = document({ ...schemas.RoleInput.properties, _id: str() });
schemas.Settings.properties._id = { type: 'string', const: 'store' };
// Response documents may contain server fields not accepted by input validation.
schemas.Product.required = [];

const paths = {};
const query = (name, schema, description, required = false) => ({
  name,
  in: 'query',
  schema,
  description,
  required,
});
const page = query('page', { ...integer(1, 100000), default: 1 }, 'Página (base 1).');
const json = (schema) => ({ 'application/json': { schema } });
const errors = {
  400: 'Datos inválidos, JSON mal formado o regla de validación incumplida.',
  401: 'Sesión ausente, vencida, revocada o credenciales incorrectas.',
  403: 'Permisos o sector insuficientes, Origin no permitido o CSRF inválido.',
  404: 'Recurso inexistente o fuera del alcance del usuario.',
  409: 'Conflicto: revisión desactualizada, estado incompatible, duplicado o clave idempotente reutilizada.',
  413: 'Cuerpo demasiado grande: 64 KB en general, 3 MB para crear/actualizar productos.',
  429: 'Límite de solicitudes alcanzado. Esperar Retry-After antes de reintentar.',
  500: 'Error interno. Informar requestId; no se exponen detalles internos.',
};
function add(method, path, tag, summary, response, options = {}) {
  const {
    body,
    public: isPublic = false,
    description = '',
    parameters = [],
    code = 200,
    admin = false,
    permission = tag,
  } = options;
  const mutation = method !== 'get';
  const codes = new Set([
    429,
    500,
    ...(isPublic ? [] : [401, 403]),
    ...(mutation ? [400, 403, 409, 413] : []),
    ...(path.includes('{') ? [400, 404] : []),
    ...(parameters.length ? [400] : []),
  ]);
  if (path === '/auth/login') codes.add(401);
  const operation = {
    tags: [tag],
    summary,
    operationId: `${method}_${path.replace(/[^a-zA-Z0-9]+/g, '_')}`,
    description: `${isPublic ? 'Acceso público.' : admin ? 'Solo ADMIN.' : `Requiere sesión y permiso ${permission}; ADMIN tiene acceso completo.`} ${description}${mutation ? ' Requiere Origin incluido en CORS_ORIGINS.' : ''}`,
    security: isPublic ? [] : [mutation ? { session: [], csrf: [] } : { session: [] }],
    parameters: [
      ...Array.from(path.matchAll(/\{(\w+)\}/g), ([, name]) => ({
        name,
        in: 'path',
        required: true,
        schema: name === 'week' ? date : name === 'code' || path.startsWith('/roles') ? str() : id,
        description:
          name === 'week' ? 'Lunes real de la semana, YYYY-MM-DD.' : 'Identificador del recurso.',
      })),
      ...parameters,
    ],
    responses: Object.fromEntries(
      [...codes].map((code) => [code, { $ref: `#/components/responses/Error${code}` }]),
    ),
  };
  operation.responses[code] = {
    description:
      code === 201
        ? 'Registro creado (o resultado del reintento idempotente).'
        : 'Operación completada.',
    content: json(response),
    headers: {
      'X-Request-ID': {
        schema: { type: 'string', format: 'uuid' },
        description: 'Identificador de seguimiento.',
      },
    },
  };
  if (body) operation.requestBody = { required: true, content: json(body) };
  (paths[path] ??= {})[method] = operation;
}
const paginated = (schema) => object({ items: array(schema), total: integer() });
add(
  'get',
  '/health',
  'Sistema',
  'Estado de la conexión a MongoDB',
  object({ status: enumeration(['ok']) }),
  { public: true },
);
paths['/health'].get.responses[503] = {
  description: 'MongoDB no está conectado.',
  content: json(object({ status: enumeration(['unavailable']) })),
};
add('post', '/auth/login', 'Sesión', 'Iniciar sesión con alias o email', ref('Session'), {
  public: true,
  body: {
    ...object(
      {
        identifier: str(254, 1),
        email: { type: 'string', format: 'email', maxLength: 254 },
        password: str(72, 1),
      },
      ['password'],
    ),
    oneOf: [
      { required: ['identifier'], not: { required: ['email'] } },
      { required: ['email'], not: { required: ['identifier'] } },
    ],
  },
  description:
    'Cookie session HttpOnly, SameSite=Strict, duración 8 h. Exactamente identifier o email. Máximo 15 intentos por 15 minutos. En Swagger ejecutar login; el CSRF se aplica automáticamente en esta pestaña.',
});
add('get', '/auth/me', 'Sesión', 'Consultar sesión y recuperar CSRF', ref('Session'), {
  permission: 'cualquier usuario activo',
});
add('post', '/auth/logout', 'Sesión', 'Cerrar sesión', ref('Ok'), {
  permission: 'cualquier usuario activo',
});
add(
  'get',
  '/public/catalog',
  'Público',
  'Catálogo disponible en la web',
  object({
    products: array(ref('Product')),
    settings: { anyOf: [ref('Settings'), { type: 'null' }] },
  }),
  { public: true, description: 'Hasta 1000 productos activos y visibles.' },
);
add(
  'get',
  '/public/menu',
  'Público',
  'Menú publicado de la semana actual',
  object({ today: date, menu: { anyOf: [ref('Menu'), { type: 'null' }] } }),
  { public: true },
);
add(
  'post',
  '/public/orders',
  'Público',
  'Solicitar pedido para retiro',
  object({ _id: id, totalCents: cents, status: enumeration(['PENDING']) }),
  {
    public: true,
    body: object({ ...contact, note: str(500), items }),
    code: 201,
    description:
      'No registra cobro ni reserva stock. Precios calculados por el servidor. Límite público compartido: 30 solicitudes/hora.',
  },
);
add('post', '/public/inquiries', 'Público', 'Enviar consulta', object({ _id: id }), {
  public: true,
  body: object({ ...contact, message: str(2000, 10) }),
  code: 201,
  description: 'Límite público compartido: 30 solicitudes/hora.',
});
for (const prefix of ['', '/public']) {
  const path = `${prefix}/products/{id}/images/{imageId}`;
  add(
    'get',
    path,
    prefix ? 'Público' : 'Productos',
    'Obtener foto WebP',
    {},
    {
      public: !!prefix,
      permission: 'products o cash',
      description:
        'La versión pública exige producto activo y visible. Caché de una hora; ETag por imagen.',
    },
  );
  paths[path].get.responses[200].content = {
    'image/webp': { schema: { type: 'string', format: 'binary' } },
  };
  paths[path].get.responses[304] = { description: 'Imagen sin cambios (ETag).' };
}
add('get', '/products', 'Productos', 'Listar productos no eliminados', array(ref('Product')), {
  permission: 'products o cash',
  description: 'Hasta 1000; incluye inactivos y ocultos en la web.',
});
for (const [method, path] of [
  ['post', '/products'],
  ['put', '/products/{id}'],
])
  add(method, path, 'Productos', 'Guardar producto y fotos', ref('Product'), {
    admin: true,
    body: ref('ProductInput'),
    code: method === 'post' ? 201 : 200,
    description:
      'Hasta 6 imágenes: ID existente del producto o data URI JPG/PNG/WebP (máximo 300000 bytes de entrada). Se convierten a WebP de hasta 1200 px y 250000 bytes. Omitir images conserva fotos; [] las elimina. Primera foto: portada.',
  });
add(
  'patch',
  '/products/{id}/status',
  'Productos',
  'Cambiar disponibilidad o visibilidad web',
  ref('Product'),
  { admin: true, body: { ...object({ active: bool, webVisible: bool }, []), minProperties: 1 } },
);
add('delete', '/products/{id}', 'Productos', 'Eliminar producto y sus fotos', ref('Ok'), {
  admin: true,
  description: 'Baja lógica; conserva ventas y pedidos históricos.',
});
add(
  'get',
  '/settings',
  'Administración',
  'Consultar datos públicos del comercio',
  { anyOf: [ref('Settings'), { type: 'null' }] },
  { admin: true },
);
add('put', '/settings', 'Administración', 'Actualizar datos del comercio', ref('Settings'), {
  admin: true,
  body: ref('SettingsInput'),
});
add(
  'get',
  '/users',
  'Administración',
  'Listar usuarios con permisos efectivos',
  array(ref('User')),
  { admin: true, description: 'Hasta 200, ordenados por nombre.' },
);
const username = {
  ...str(40, 2),
  pattern: '^[a-zA-Z0-9._-]+$',
  description: 'Se normaliza a minúsculas.',
};
const email = { type: 'string', maxLength: 254, description: 'Email válido; vacío para quitarlo.' };
const password = { ...str(72, 4), format: 'password', description: 'Máximo 72 bytes UTF-8.' };
const role = {
  ...str(80, 1),
  not: { const: 'ADMIN' },
  description: 'Identificador de rol existente; no permite promover a ADMIN.',
};
add('post', '/users', 'Administración', 'Crear cuenta', ref('User'), {
  admin: true,
  code: 201,
  body: object({ name: str(100, 2), username, email, password, role }, [
    'name',
    'password',
    'role',
  ]),
  description: 'Requiere username o email no vacío.',
});
add('patch', '/users/{id}', 'Administración', 'Editar acceso de una cuenta', ref('User'), {
  admin: true,
  body: { ...object({ active: bool, username, email, role }, []), minProperties: 1 },
  description: 'No permite desactivar la propia cuenta ni alterar el rol ADMIN.',
});
add(
  'patch',
  '/users/{id}/password',
  'Administración',
  'Cambiar contraseña y revocar sesiones',
  ref('Ok'),
  { admin: true, body: object({ password }) },
);
add(
  'get',
  '/audit',
  'Administración',
  'Consultar últimos 100 eventos de auditoría',
  array(
    document({
      actorId: { type: ['object', 'null'], properties: { _id: id, name: str() } },
      action: str(),
      targetId: str(),
      details: { type: 'object' },
      createdAt: { type: 'string', format: 'date-time' },
    }),
  ),
  { admin: true },
);
add('get', '/roles', 'Roles', 'Listar roles y accesos', array(ref('Role')), { admin: true });
for (const method of ['post', 'patch'])
  add(method, method === 'post' ? '/roles' : '/roles/{id}', 'Roles', 'Guardar rol', ref('Role'), {
    admin: true,
    body: ref('RoleInput'),
    code: method === 'post' ? 201 : 200,
    description:
      'Reemplaza nombre, permisos y zonas. ADMIN es inmutable; cambios aplican a sesiones abiertas.',
  });
add('delete', '/roles/{id}', 'Roles', 'Eliminar rol sin usuarios asignados', ref('Ok'), {
  admin: true,
  description: '409 si hay cuentas asignadas, incluso inactivas. ADMIN protegido (403).',
});
for (const [path, tag, schema, max] of [
  ['payment-methods', 'Medios de pago', 'Payment', 40],
  ['expense-categories', 'Tipos de gasto', 'ExpenseCategory', 60],
]) {
  add('get', `/${path}`, tag, 'Listar opciones y referencias históricas', array(ref(schema)), {
    permission: 'cash (o ADMIN)',
    description: 'Incluye inactivos y eliminados para interpretar movimientos anteriores.',
  });
  add('post', `/${path}`, tag, 'Crear opción', array(ref(schema)), {
    admin: true,
    body: object({ label: str(max, 2) }),
    code: 201,
  });
  const properties = {
    label: str(max, 2),
    active: bool,
    ...(schema === 'Payment'
      ? {
          discountEnabled: bool,
          discountPercent: { type: 'number', minimum: 0, maximum: 100, multipleOf: 0.01 },
          discountPedidosYa: bool,
        }
      : {}),
  };
  add('patch', `/${path}/{code}`, tag, 'Editar opción', array(ref(schema)), {
    admin: true,
    body: { ...object(properties, []), minProperties: 1 },
    description:
      'Debe quedar una opción activa. Descuento habilitado requiere porcentaje positivo. No permite editar opciones eliminadas.',
  });
  add(
    'delete',
    `/${path}/{code}`,
    tag,
    'Eliminar opción conservando referencias históricas',
    array(ref(schema)),
    { admin: true, description: 'Debe quedar una opción activa; baja lógica.' },
  );
}
add('get', '/orders', 'Pedidos web', 'Listar pedidos', array(ref('Order')), {
  permission: 'orders',
  parameters: [
    query('pendingToday', enumeration(['1']), 'Filtrar pendientes de hoy también para ADMIN.'),
  ],
  description: 'Hasta 200. Otros perfiles solo ven pendientes de hoy en zona horaria del comercio.',
});
add('patch', '/orders/{id}/status', 'Pedidos web', 'Cambiar estado del pedido', ref('Order'), {
  permission: 'orders',
  body: status,
  description:
    'PENDING → CONFIRMED → READY → COMPLETED. Finalizar exige cobro; cancelar solo antes de cobrar.',
});
add('get', '/inquiries', 'Consultas', 'Listar últimas 200 consultas', array(ref('Inquiry')), {
  admin: true,
});
add('patch', '/inquiries/{id}', 'Consultas', 'Resolver o reabrir consulta', ref('Inquiry'), {
  admin: true,
  body: object({ status: enumeration(['NEW', 'RESOLVED']) }),
});
add(
  'get',
  '/menus',
  'Menús',
  'Listar semanas guardadas',
  object({
    rows: array(object({ weekStart: date, published: bool, revision })),
    total: integer(),
    page: integer(1),
    pageSize: integer(12, 12),
  }),
  {
    permission: 'menu',
    parameters: [{ ...page, schema: { ...integer(1, 10000), default: 1 } }],
    description: '12 por página, semanas más recientes primero.',
  },
);
add('get', '/menus/{week}', 'Menús', 'Consultar semana o plantilla vacía', ref('Menu'), {
  permission: 'menu',
  description: 'Si no existe devuelve plantilla con revisión 0.',
});
add('put', '/menus/{week}', 'Menús', 'Guardar planificación semanal', ref('Menu'), {
  permission: 'menu',
  body: object(menu),
  description:
    'Seis días consecutivos de lunes a sábado. Publicar requiere una opción en día abierto. Revisión obsoleta: 409.',
});
add('delete', '/menus/{week}', 'Menús', 'Eliminar semana y devolver plantilla', ref('Menu'), {
  permission: 'menu',
  body: object({ revision: integer(1) }),
});
add(
  'get',
  '/menus/{week}/pdf',
  'Menús',
  'Descargar menú guardado en PDF',
  {},
  { permission: 'menu' },
);
paths['/menus/{week}/pdf'].get.responses[200].content = {
  'application/pdf': { schema: { type: 'string', format: 'binary' } },
};
for (const [path, tag, schema, permission] of [
  ['production-orders', 'Producción', 'Production', 'production'],
  ['supplier-orders', 'Proveedores', 'Supplier', 'suppliers'],
]) {
  const production = schema === 'Production';
  const parameters = [
    query('sector', enumeration(production ? sectors : roles), 'Sector permitido para el usuario.'),
    page,
    ...(production
      ? [
          query(
            'view',
            { ...enumeration(['active', 'history']), default: 'active' },
            'Activos o historial.',
          ),
          query('scheduledDate', date, 'Fecha programada.'),
        ]
      : [
          query(
            'status',
            {
              ...enumeration(['OPEN', 'PENDING', 'ORDERED', 'COMPLETED', 'CANCELLED']),
              default: 'OPEN',
            },
            'OPEN incluye PENDING y ORDERED.',
          ),
          query('priority', integer(0, 2), '0 normal, 1 necesario, 2 urgente.'),
        ]),
  ];
  add(
    'get',
    `/${path}`,
    tag,
    'Listar pedidos del sector autorizado',
    production ? array(ref('ProductionOrder')) : paginated(ref('SupplierOrder')),
    { permission, parameters, description: '50 por página. Respeta zonas del usuario.' },
  );
  add(
    'get',
    `/${path}/summary`,
    tag,
    'Resumen de todos los registros autorizados',
    production
      ? object({
          date,
          sectors: array(
            object({
              sector: enumeration(sectors),
              pending: integer(),
              current: integer(),
              completed: integer(),
            }),
          ),
        })
      : object({
          totals: {
            type: 'object',
            properties: {
              pending: integer(),
              active: integer(),
              urgent: integer(),
              completed: integer(),
            },
          },
          sectors: array({ type: 'object' }),
        }),
    {
      permission,
      description:
        'Independiente de filtros y paginación. Excluye cancelados; producción distingue activos de hoy, proveedores destaca urgentes.',
    },
  );
  for (const method of ['post', 'patch'])
    add(
      method,
      `/${path}${method === 'patch' ? '/{id}' : ''}`,
      tag,
      'Guardar pedido',
      ref(`${schema}Order`),
      {
        permission,
        code: method === 'post' ? 201 : 200,
        body: ref(`${schema}Input`),
        description: production
          ? 'No cambia sector al editar. Cerrados no editables. Fecha omitida: hoy al crear, conserva al editar; null sin fecha. Unidad omitida: unidad al crear, conserva al editar.'
          : 'Solo se editan PENDING, sin cambiar sector. No envía mensajes ni compra automáticamente.',
      },
    );
  add('patch', `/${path}/{id}/status`, tag, 'Cambiar estado', ref(`${schema}Order`), {
    permission,
    body: production
      ? status
      : object({ status: enumeration(['ORDERED', 'COMPLETED', 'CANCELLED']) }),
    description: production
      ? 'PENDING → CONFIRMED o READY; CONFIRMED → READY; READY → COMPLETED. CANCELLED desde cualquier activo. No reabre cerrados.'
      : 'ADMIN/MOSTRADOR o rol personalizado con permiso suppliers; respeta zonas. PENDING → ORDERED → COMPLETED; cancelar desde PENDING/ORDERED.',
  });
}
add(
  'get',
  '/production-orders/options',
  'Producción',
  'Opciones de productos y menú sin precios',
  object({
    date,
    menu: { type: ['object', 'null'] },
    options: array(
      object(
        { id: str(), name: str(), unit, source: enumeration(['product', 'menu']), category: str() },
        ['id', 'name', 'unit', 'source'],
      ),
    ),
  }),
  {
    permission: 'production',
    parameters: [query('date', date, 'Por defecto hoy en la zona horaria del comercio.')],
    description:
      'Productos activos (también ocultos en web) y menú guardado; días cerrados no ofrecen platos.',
  },
);
add(
  'get',
  '/cash/current',
  'Caja',
  'Consultar turno abierto y movimientos',
  object(
    {
      session: { anyOf: [ref('Cash'), { type: 'null' }] },
      sales: array(ref('Sale')),
      expenses: array(ref('Expense')),
      summary: { type: 'object', description: 'Totales y arqueo solo para ADMIN.' },
    },
    ['session', 'sales', 'expenses'],
  ),
  {
    permission: 'cash',
    description:
      'Hasta 1000 ventas visibles; resumen calculado sobre todas. La sesión oculta arqueo a perfiles no ADMIN.',
  },
);
add('get', '/cash/history', 'Caja', 'Consultar últimos 60 cierres', array(ref('Cash')), {
  admin: true,
  permission: 'cash',
});
add(
  'get',
  '/cash/history/{id}',
  'Caja',
  'Consultar ventas y gastos de caja cerrada',
  object({ sales: array(ref('Sale')), expenses: array(ref('Expense')) }),
  { admin: true },
);
add('post', '/cash/open', 'Caja', 'Abrir caja', ref('Cash'), {
  permission: 'cash',
  code: 201,
  body: object({ openingCents: cents }),
  description: 'Una sola caja abierta por comercio.',
});
add('post', '/cash/sales', 'Caja', 'Registrar cobro', ref('Sale'), {
  permission: 'cash',
  code: 201,
  body: object(
    {
      idempotencyKey: uuid,
      items,
      paymentMethod: payment,
      manualAmountCents: { ...cents, minimum: 1 },
      orderId: id,
      description: str(500),
      salesChannel: enumeration(['LOCAL', 'PEDIDOS_YA']),
    },
    ['idempotencyKey', 'items', 'paymentMethod'],
  ),
  description:
    'Requiere caja abierta. Venta libre: productId 000000000000000000000001, quantity 1 y manualAmountCents. No combinar venta libre/PEDIDOS_YA con orderId. Calcula precios y descuento vigente; reintento conserva cobro original.',
});
add('patch', '/cash/sales/{id}', 'Caja', 'Corregir venta del turno abierto', ref('Sale'), {
  admin: true,
  body: object({
    revision,
    description: str(500),
    paymentMethod: payment,
    items: { ...items, items: object({ productId: id, quantity, priceCents: cents }) },
  }),
  description:
    'Caja cerrada o revisión obsoleta: 409. Mismo medio conserva descuento histórico; cambiar medio aplica el vigente.',
});
add('get', '/cash/expenses', 'Caja', 'Consultar últimos 500 gastos', array(ref('Expense')), {
  admin: true,
  parameters: [query('sessionId', id, 'Filtrar por caja.')],
});
add('post', '/cash/expenses', 'Caja', 'Registrar gasto del turno abierto', ref('Expense'), {
  permission: 'cash',
  code: 201,
  body: object({ idempotencyKey: uuid, ...expense }),
});
add('patch', '/cash/expenses/{id}', 'Caja', 'Corregir gasto del turno abierto', ref('Expense'), {
  admin: true,
  body: object({ revision, ...expense }),
  description: 'Recalcula arqueo; caja cerrada o revisión obsoleta: 409.',
});
add('post', '/cash/close', 'Caja', 'Cerrar caja con conteo y comprobante', ref('Cash'), {
  permission: 'cash',
  body: object({ countedCents: cents, note: str(500) }),
  description:
    'Guarda closingReceipt con la instantánea completa del cierre. No admite nuevos movimientos sobre la caja cerrada.',
});
add(
  'post',
  '/finance/expenses',
  'Finanzas',
  'Registrar gasto administrativo por fecha',
  ref('Expense'),
  {
    admin: true,
    code: 201,
    body: object({ idempotencyKey: uuid, businessDate: date, ...expense }),
    description:
      'Vincula a la última caja de esa fecha, si existe, y ajusta arqueo. No modifica el comprobante de cierre guardado.',
  },
);
const aggregates = {
  type: 'object',
  properties: {
    totals: array({ type: 'object' }),
    days: array({ type: 'object' }),
    methods: array({ type: 'object' }),
  },
};
add(
  'get',
  '/finance/reports',
  'Finanzas',
  'Reporte de ventas y gastos por período',
  object({
    sales: {
      ...aggregates,
      properties: {
        ...aggregates.properties,
        products: array({ type: 'object' }),
        rows: array(ref('Sale')),
      },
    },
    expenses: {
      ...aggregates,
      properties: {
        ...aggregates.properties,
        categories: array({ type: 'object' }),
        rows: array(ref('Expense')),
      },
    },
    from: date,
    to: date,
    page: integer(1),
    expensePage: integer(1),
    pageSize: integer(25, 25),
  }),
  {
    admin: true,
    parameters: [
      query('from', date, 'Inicio inclusivo.', true),
      query('to', date, 'Fin inclusivo; período máximo 366 días.', true),
      page,
      { ...page, name: 'expensePage' },
    ],
    description:
      '25 ventas y 25 gastos por página; agregados sobre todo el período, según zona horaria del comercio.',
  },
);

export const openapi = {
  openapi: '3.1.0',
  info: {
    title: '9 de Julio · API',
    version: '1.0.0',
    description:
      'API de panadería: catálogo, pedidos, producción, proveedores, caja y administración. Importes en centavos ARS; fechas de calendario YYYY-MM-DD, instantes ISO UTC. Autenticación mediante cookie HttpOnly (no Bearer). Ejecutar /auth/login o /auth/me antes de mutaciones privadas: Swagger aplica el CSRF recibido. Todas las escrituras exigen Origin permitido en CORS_ORIGINS, también las públicas. Acceso por permisos del rol y zonas; ADMIN completo. Límite global 240 solicitudes/minuto por IP; límites adicionales indicados por operación. Los errores incluyen message y requestId, correlacionado con X-Request-ID. Ante 409 recargar estado; ante 429 esperar Retry-After. Solo reintentar ventas/gastos con la misma clave y cuerpo. Try it out ejecuta operaciones reales sobre la base configurada.',
  },
  servers: [{ url: '/api', description: 'Mismo origen que Swagger (compatible con proxy Vite).' }],
  tags: [
    ...new Set(
      Object.values(paths).flatMap((methods) => Object.values(methods).flatMap((op) => op.tags)),
    ),
  ].map((name) => ({ name })),
  paths,
  components: {
    schemas,
    securitySchemes: {
      session: {
        type: 'apiKey',
        in: 'cookie',
        name: 'session',
        description: 'Se obtiene mediante /auth/login; el navegador la envía automáticamente.',
      },
      csrf: {
        type: 'apiKey',
        in: 'header',
        name: 'X-CSRF-Token',
        description:
          'Token devuelto por /auth/login o /auth/me. Swagger lo mantiene solo en memoria.',
      },
    },
    responses: Object.fromEntries(
      Object.entries(errors).map(([code, description]) => [
        `Error${code}`,
        {
          description,
          headers: {
            'X-Request-ID': { schema: { type: 'string', format: 'uuid' } },
            ...(code === '429'
              ? {
                  'Retry-After': {
                    description: 'Segundos hasta poder reintentar.',
                    schema: integer(),
                  },
                }
              : {}),
          },
          content: {
            'application/json': {
              schema: ref('Error'),
              example: { message: description, requestId: 'c6c13345-b234-4d94-9cc2-9ca640b15844' },
            },
          },
        },
      ]),
    ),
  },
};
