# Contrato v1

Base `/api`. JSON, errores `{message, requestId}`; validación 400, sesión 401, permisos 403, inexistente 404, conflicto 409. IDs MongoDB. Fechas ISO UTC. Importes **enteros en centavos ARS**. Cantidades expresadas en unidades de venta (unidad, docena, kg); kg admite hasta tres decimales. El servidor calcula los precios iniciales y todos los totales; la edición autenticada admite ajustar el precio de cada línea.

Públicos: GET `/health`, GET `/public/catalog` → `{products,settings}`; POST `/public/orders` `{customerName,phone,note,items:[{productId,quantity}]}` → solicitud pendiente; POST `/public/inquiries` `{customerName,phone,message}`. Pedidos e inquiries no generan ingresos.

Autenticación: POST `/auth/login` `{email,password}` → `{user,csrfToken}`, cookie HttpOnly de 8 horas; GET `/auth/me` → mismo formato; POST `/auth/logout`. Mutaciones internas requieren `X-CSRF-Token` y Origin permitido. No existe registro público. Crear administrador mediante seed local con credenciales por entorno.

ADMIN y MOSTRADOR: GET `/products`; GET `/cash/current`; POST `/cash/open` `{openingCents}`; POST `/cash/sales` `{idempotencyKey,items,paymentMethod,orderId?,description?}`; POST `/cash/close` `{countedCents,note}`; POST `/cash/expenses` `{idempotencyKey,amountCents,description,category,paymentMethod}`; GET `/orders`; PATCH `/orders/:id/status` `{status}`. Cualquier integrante puede operar la caja abierta. Una caja por comercio. Medios: CASH/CARD/TRANSFER. Gastos: DAILY (diario), SUPPLIER (pago a proveedor), OTHER (otro). Monto positivo en centavos, descripción de 3 a 500 caracteres, UUID para reintentos.

MOSTRADOR recibe `{session,sales}`: ventas individuales del turno (sin claves de reintento) y sesión con ID, estado, jornada y fechas. Apertura/cierre también excluyen fondo, arqueo, diferencia y totales; ventas devuelven únicamente la operación individual. No puede acceder a historial de cajas, listado de gastos, consultas, auditoría ni configuración. Pedidos limitados a PENDING/CONFIRMED/READY creados hoy según zona del comercio; no puede cambiar ni cobrar pedidos fuera de ese alcance.

ADMIN recibe `{session,sales,expenses,summary}`. GET `/cash/history` conserva últimos 60 cierres, incluyendo gastos por medio; GET `/cash/expenses?sessionId=...` lista últimos 500 gastos (filtro opcional de caja), con responsable y fecha. GET/PATCH `/inquiries` es exclusivo ADMIN. GET `/orders?pendingToday=1` permite filtrar el tablero del día también para administración. UUID de gasto/venta se reutiliza solo para la misma intención, payload y usuario.

ADMIN: POST `/products`, PUT `/products/:id` `{name,description,category,priceCents,unit,active,featured}`; GET/PUT `/settings` `{businessName,tagline,description,address,hours,phone,whatsapp,announcement}`; GET/POST `/users` y PATCH `/users/:id` `{active}`. Usuarios nuevos `{name,email,password,role}`. Roles ADMIN/MOSTRADOR. GET `/audit` (últimos 100 eventos).

Los productos pueden desactivarse o eliminarse del catálogo con baja lógica para conservar el historial. Los cierres son inmutables; las ventas solo pueden editarse mientras su caja esté abierta. No se permiten ventas sin caja abierta ni sobre caja cerrada. Cierre compara efectivo contado con fondo inicial + ventas CASH − gastos CASH. CARD y TRANSFER se informan aparte. Transacciones MongoDB serializan ventas/cierre sobre el documento de caja; requieren replica set. Orden web puede cobrarse una sola vez y nunca si está cancelada. Estados: PENDING → CONFIRMED → READY → COMPLETED; cancelación antes de COMPLETED y sin cobro. Finalizar pedido requiere pago.

Listados operativos acotados; historial últimas 60 cajas, ventas de caja hasta 1000 en pantalla, pedidos y consultas últimos 200, resumen sobre todas las ventas persistidas. Para grandes volúmenes extender con paginación antes de producción.

PATCH `/cash/sales/:id` (ADMIN/MOSTRADOR): `{revision,description,paymentMethod,items:[{productId,quantity,priceCents}]}`. Descripción opcional al crear (hasta 500 caracteres); al editar enviar texto vacío para quitarla. Precio por unidad de venta en centavos. Recalcula totales y actualiza el pedido vinculado, sin cambiar el catálogo. Requiere la revisión leída (0 para ventas anteriores); revisión desactualizada o caja cerrada: 409. Registra responsable y valores antes/después en SALE_UPDATED. Edición y cierre se serializan en transacción. El panel muestra ventas del turno y no muestra historial de cierres; el endpoint administrativo se conserva.

## Reportes y gastos administrativos

ADMIN dispone de `/reportes`: filtros por día, mes y período de hasta 366 días, totales sin truncamiento, ventas y gastos paginados (25 por página), evolución diaria, medios de pago y categorías. Productos agrupados por ID y unidad; ranking por cantidad separado para kg/unidad/docena. Los reportes usan la fecha de venta en la zona del comercio, no la fecha de apertura del turno. Los cambios de una venta se reflejan en su fecha original.

POST `/api/finance/expenses`: `{idempotencyKey,businessDate,amountCents,description,category,paymentMethod}`. Solo ADMIN, requiere sesión y CSRF. Fecha real YYYY-MM-DD. Categorías DAILY/SUPPLIER/SERVICES/SALARY/RENT/TAX/MAINTENANCE/OTHER. Disponible sin caja y con caja abierta o cerrada. Se registra sin cashSessionId, con auditoría y reintentos idempotentes; nunca modifica un arqueo. Los pagos realizados con dinero de caja se registran por `/cash/expenses` mientras esté abierta. No registrar el mismo pago por ambos caminos.

GET `/api/finance/reports?from=YYYY-MM-DD&to=YYYY-MM-DD&page=1&expensePage=1`: exclusivo ADMIN. Lectura consistente de ventas y gastos mediante snapshot MongoDB. Los gastos administrativos usan businessDate; los anteriores de caja usan su fecha de creación local. Ventas menos gastos es un indicador de movimientos registrados, no utilidad contable ni saldo físico. Pedidos sin cobrar y fondos de apertura no suman ventas.

## Fotos y administración de productos

POST `/products` y PUT `/products/:id` admiten `images` opcional: hasta 6 elementos ordenados. Cada elemento es un ID de una foto ya asociada al mismo producto o un data URL JPG/PNG/WebP (máximo 400000 caracteres y 300000 bytes decodificados). Omitir `images` conserva las fotos existentes; `[]` las elimina. La primera es la portada. Se rechazan IDs ajenos o repetidos, archivos inválidos y formatos no admitidos. El panel reduce las fotos originales (hasta 20 MB) antes de enviarlas.

El servidor decodifica y vuelve a comprimir cada foto en WebP, elimina metadatos y limita a 1200 × 1200 y 250000 bytes. Producto, fotos y auditoría se guardan en una transacción; las fotos retiradas se eliminan de la colección ProductImage. Los listados solo devuelven IDs, nunca binarios ni base64. Respaldar esta colección junto con Product en las copias de MongoDB. No hace falta un volumen de archivos adicional.

GET `/public/products/:id/images/:imageId` entrega una foto WebP de un producto activo; GET `/products/:id/images/:imageId` permite previsualizar fotos de productos inactivos con sesión ADMIN/MOSTRADOR. Respuestas con ETag y caché de una hora (las copias ya descargadas pueden conservarse ese tiempo). El carrusel solicita solo la foto actual y usa carga diferida; sin fotos conserva la ilustración del catálogo.

PATCH `/products/:id/status` `{active:boolean}` y DELETE `/products/:id` requieren ADMIN, Origin permitido y CSRF. Eliminar retira el producto de los listados, lo desactiva y borra sus fotos; conserva el documento para las referencias de ventas y pedidos históricos. No se puede reactivar ni editar un producto eliminado. Todas las acciones quedan auditadas. El panel permite combinar búsqueda, categoría y estado e imprimir los resultados filtrados.

