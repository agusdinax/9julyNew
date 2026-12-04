# Contrato v1

Swagger interactivo: `/api/docs/`. Contrato OpenAPI: `/api/openapi.json`. Ver [acceso, autenticación y errores](SWAGGER.md).



## Menú del día



ADMIN, MOSTRADOR y COCINA: GET/PUT `/menus/:week` y GET `/menus/:week/pdf`, con `week` lunes real YYYY-MM-DD. GET devuelve la semana guardada o una plantilla vacía con revisión 0. PUT requiere CSRF y `{revision,published,days,vegetarian,salads,notes}`. `days` contiene exactamente seis días consecutivos de lunes a sábado: `{date,closed,closedLabel,sandwiches,caloric,light}`. Textos de platos hasta 240 caracteres, motivo 1–40, vegetarianas/ensaladas hasta 600, observaciones hasta 300. Publicar requiere alguna opción en un día abierto. Guardado transaccional con auditoría; revisión desactualizada responde 409 para evitar sobrescribir cambios ajenos. No modifica pedidos de clientes ni ventas.



GET `/public/menu` devuelve `{today,menu}`: solo la semana vigente publicada, según zona horaria del comercio; `menu:null` si no existe o no está publicada. No expone responsable ni datos internos. El PDF protegido descarga la última versión guardada en A4 horizontal con grilla semanal, logo, opciones comunes y observaciones. Textos largos continúan en otra página sin recortes. Semanas futuras e históricas se administran por fecha sin sustituir la actual.



Base `/api`. JSON, errores `{message, requestId}`; validación 400, sesión 401, permisos 403, inexistente 404, conflicto 409. IDs MongoDB. Fechas ISO UTC. Importes **enteros en centavos ARS**. Cantidades expresadas en unidades de venta (unidad, docena, kg); kg admite hasta tres decimales. El servidor calcula los precios iniciales y todos los totales; la edición autenticada admite ajustar el precio de cada línea.



Públicos: GET `/health`, GET `/public/catalog` → `{products,settings}`; POST `/public/orders` `{customerName,phone,note,items:[{productId,quantity}]}` → solicitud pendiente; POST `/public/inquiries` `{customerName,phone,message}`. Pedidos e inquiries no generan ingresos.



Autenticación: POST `/auth/login` `{identifier,password}` (alias o email; se conserva `{email,password}` por compatibilidad) → `{user,csrfToken}`, cookie HttpOnly de 8 horas; GET `/auth/me` → mismo formato; POST `/auth/logout`. Mutaciones internas requieren `X-CSRF-Token` y Origin permitido. No existe registro público. Crear administrador mediante seed local con credenciales por entorno.



ADMIN y MOSTRADOR: GET `/products`; GET `/cash/current`; POST `/cash/open` `{openingCents}`; POST `/cash/sales` `{idempotencyKey,items,paymentMethod,orderId?,description?}`; POST `/cash/close` `{countedCents,note}`; POST `/cash/expenses` `{idempotencyKey,amountCents,description,category,paymentMethod}`; GET `/orders`; PATCH `/orders/:id/status` `{status}`. Cualquier integrante puede operar la caja abierta. Una caja por comercio. Medios: CASH/CARD/TRANSFER. Gastos: DAILY (diario), SUPPLIER (pago a proveedor), OTHER (otro). Monto positivo en centavos, descripción de 3 a 500 caracteres, UUID para reintentos.



MOSTRADOR recibe `{session,sales,expenses}`: ventas individuales del turno (sin claves de reintento) y sesión con ID, estado, jornada y fechas. La apertura excluye fondo, arqueo, diferencia y totales; el cierre mantiene esos campos fuera del nivel superior pero devuelve `closingReceipt` con el comprobante completo para quien confirma el cierre; ventas devuelven únicamente la operación individual. No puede acceder a historial de cajas, listado de gastos, consultas, auditoría ni configuración. Pedidos limitados a PENDING/CONFIRMED/READY creados hoy según zona del comercio; no puede cambiar ni cobrar pedidos fuera de ese alcance.



ADMIN recibe `{session,sales,expenses,summary}`. GET `/cash/history` conserva últimos 60 cierres, incluyendo gastos por medio; GET `/cash/expenses?sessionId=...` lista últimos 500 gastos (filtro opcional de caja), con responsable y fecha. GET/PATCH `/inquiries` es exclusivo ADMIN. GET `/orders?pendingToday=1` permite filtrar el tablero del día también para administración. UUID de gasto/venta se reutiliza solo para la misma intención, payload y usuario.



ADMIN: POST `/products`, PUT `/products/:id` `{name,description,category,priceCents,unit,active,featured}`; GET/PUT `/settings` `{businessName,tagline,description,address,hours,phone,whatsapp,announcement}`; GET/POST `/users` y PATCH `/users/:id` `{active?,username?,email?}` (email vacío lo elimina). Usuarios nuevos `{name,username,email?,password,role}`; por compatibilidad se admite email sin username. Alias único de 2–40 caracteres, letras ASCII, números, punto, guion y guion bajo; se normaliza a minúsculas. Email opcional y único cuando está presente. Contraseña de 4–72 caracteres y hasta 72 bytes UTF-8. Roles ADMIN/MOSTRADOR. GET `/audit` (últimos 100 eventos).



Los productos pueden desactivarse o eliminarse del catálogo con baja lógica para conservar el historial. Los cierres son inmutables; las ventas solo pueden editarse mientras su caja esté abierta. No se permiten ventas sin caja abierta ni sobre caja cerrada. Cierre compara efectivo contado con fondo inicial + ventas CASH − gastos CASH. CARD y TRANSFER se informan aparte. Transacciones MongoDB serializan ventas/cierre sobre el documento de caja; requieren replica set. Orden web puede cobrarse una sola vez y nunca si está cancelada. Estados: PENDING → CONFIRMED → READY → COMPLETED; cancelación antes de COMPLETED y sin cobro. Finalizar pedido requiere pago.



Listados operativos acotados; historial últimas 60 cajas, ventas de caja hasta 1000 en pantalla, pedidos y consultas últimos 200, resumen sobre todas las ventas persistidas. Para grandes volúmenes extender con paginación antes de producción.



PATCH `/cash/sales/:id` (ADMIN/MOSTRADOR): `{revision,description,paymentMethod,items:[{productId,quantity,priceCents}]}`. Descripción opcional al crear (hasta 500 caracteres); al editar enviar texto vacío para quitarla. Precio por unidad de venta en centavos. Recalcula totales y actualiza el pedido vinculado, sin cambiar el catálogo. Requiere la revisión leída (0 para ventas anteriores); revisión desactualizada o caja cerrada: 409. Registra responsable y valores antes/después en SALE_UPDATED. Edición y cierre se serializan en transacción. El panel muestra ventas del turno y no muestra historial de cierres; el endpoint administrativo se conserva.



## Reportes y gastos administrativos



ADMIN dispone de `/reportes`: filtros por día, mes y período de hasta 366 días, totales sin truncamiento, ventas y gastos paginados (25 por página), evolución diaria, medios de pago y categorías. Productos agrupados por ID y unidad; ranking por cantidad separado para kg/unidad/docena. Los reportes usan la fecha de venta en la zona del comercio, no la fecha de apertura del turno. Los cambios de una venta se reflejan en su fecha original.



POST `/api/finance/expenses` acepta `{idempotencyKey,businessDate,amountCents,description,category,paymentMethod}`. Solo ADMIN, requiere sesión y CSRF. El gasto se asigna a la última caja abierta en la jornada elegida, incluso si ya cerró. En un cierre actualiza los gastos y, para efectivo, el esperado y la diferencia. Conserva el conteo original. Si la jornada carece de caja, queda como gasto administrativo. El registro y la asociación comparten una transacción idempotente.



GET `/api/finance/reports?from=YYYY-MM-DD&to=YYYY-MM-DD&page=1&expensePage=1`: exclusivo ADMIN. Lectura consistente de ventas y gastos mediante snapshot MongoDB. Los gastos administrativos usan businessDate; los anteriores de caja usan su fecha de creación local. Ventas menos gastos es un indicador de movimientos registrados, no utilidad contable ni saldo físico. Pedidos sin cobrar y fondos de apertura no suman ventas.



## Fotos y administración de productos



POST `/products` y PUT `/products/:id` admiten `images` opcional: hasta 6 elementos ordenados. Cada elemento es un ID de una foto ya asociada al mismo producto o un data URL JPG/PNG/WebP (máximo 400000 caracteres y 300000 bytes decodificados). Omitir `images` conserva las fotos existentes; `[]` las elimina. La primera es la portada. Se rechazan IDs ajenos o repetidos, archivos inválidos y formatos no admitidos. El panel reduce las fotos originales (hasta 20 MB) antes de enviarlas.



El servidor decodifica y vuelve a comprimir cada foto en WebP, elimina metadatos y limita a 1200 × 1200 y 250000 bytes. Producto, fotos y auditoría se guardan en una transacción; las fotos retiradas se eliminan de la colección ProductImage. Los listados solo devuelven IDs, nunca binarios ni base64. Respaldar esta colección junto con Product en las copias de MongoDB. No hace falta un volumen de archivos adicional.



GET `/public/products/:id/images/:imageId` entrega una foto WebP de un producto activo; GET `/products/:id/images/:imageId` permite previsualizar fotos de productos inactivos con sesión ADMIN/MOSTRADOR. Respuestas con ETag y caché de una hora (las copias ya descargadas pueden conservarse ese tiempo). El carrusel solicita solo la foto actual y usa carga diferida; sin fotos conserva la ilustración del catálogo.



PATCH `/products/:id/status` `{active:boolean}` y DELETE `/products/:id` requieren ADMIN, Origin permitido y CSRF. Eliminar retira el producto de los listados, lo desactiva y borra sus fotos; conserva el documento para las referencias de ventas y pedidos históricos. No se puede reactivar ni editar un producto eliminado. Todas las acciones quedan auditadas. El panel permite combinar búsqueda, categoría y estado e imprimir los resultados filtrados.



Planificación semanal: GET /api/menus?page=1 lista semanas guardadas (12 por página, más recientes primero), exclusivo ADMIN/MOSTRADOR/COCINA. Cada lunes conserva su propio menú. La web consulta solo la semana vigente publicada, sin adelantar futuras ni reutilizar anteriores. El panel permite navegar por semanas y seleccionar las guardadas, mostrando sin publicar/programada/vigente/histórica. El resumen de los tres roles muestra el menú publicado de hoy con el mismo componente de la web, actualizado cada minuto y al recuperar foco. Cocina cuenta con resumen propio, sin acceso a caja.



### Tipos de gasto



- `GET /api/expense-categories`: ADMIN y MOSTRADOR consultan `{ code, label, active }[]`, incluyendo ocultos para interpretar el historial. Si no hay configuración guardada, devuelve las ocho categorías originales.

- `POST /api/expense-categories`: ADMIN agrega `{ label }` (2–60 caracteres, único sin distinguir mayúsculas); genera un código estable `EXP_<uuid>`. Máximo 100 categorías.

- `PATCH /api/expense-categories/:code`: ADMIN cambia `{ label?, active? }`, con al menos un campo. Debe quedar una categoría visible. Cambiar el nombre actualiza su presentación en el historial; ocultarla no elimina ni altera los gastos anteriores.

- Ambos registros de gastos (`/cash/expenses` y `/finance/expenses`) aceptan códigos configurados visibles y rechazan ocultos o inexistentes con 409. Los reintentos idempotentes de gastos anteriores siguen siendo válidos. Mutaciones requieren Origin y CSRF y quedan auditadas.



### Medios de pago y ventas libres



- `GET /api/payment-methods`: medios activos e inactivos para ADMIN y MOSTRADOR.

- `POST /api/payment-methods`: ADMIN agrega `{ label }`; devuelve la lista con un nuevo `code`.

- `PATCH /api/payment-methods/:code`: ADMIN establece `{ active }`. Debe quedar al menos uno activo. Deshabilitar conserva el historial y permite reactivar.

- Ventas y gastos aceptan los códigos activos. Al editar una venta se puede conservar su código deshabilitado. Solo `CASH` afecta el arqueo.

- `POST /api/cash/sales` admite un ítem de venta libre con `productId: "000000000000000000000001"`, `quantity: 1`, `manualAmountCents` positivo en el cuerpo y `description` opcional. Puede combinarse con productos, pero no con `orderId`. El servidor sigue calculando los precios de catálogo. Las ediciones usan `priceCents` y conservan cantidad 1; la observación admite texto vacío. El botón Pedidos Ya utiliza esta venta manual y conserva su identificación en la descripción aunque no se ingrese una observación.



### Roles y accesos



Solo ADMIN administra `GET/POST /api/roles` y `PATCH /api/roles/:id`. Los roles incluyen `name`, `permissions` (`production`, `suppliers`, `menu`, `cash`, `products`, `orders`) y `zones` (áreas existentes). Crear devuelve un identificador estable; editar afecta a todas las cuentas asignadas, incluso sesiones abiertas. Las listas vacías no conceden acceso. Los roles operativos anteriores siguen disponibles y pueden editarse; ADMIN es preconfigurado e inmutable.



`POST /api/users` y `PATCH /api/users/:id` asignan el identificador mediante `role`. No admiten permisos ni zonas individuales ni promoción a ADMIN. Login, `/auth/me` y `/users` incluyen `roleName`, permisos y zonas efectivos del rol. Los antiguos permisos individuales dejan de determinar los accesos.



El permiso `cash` habilita operaciones de caja, pero `/api/cash/current` solo devuelve el estado de la caja y una lista de ventas vacía a no administradores. El detalle de ventas, sus correcciones, los históricos, reportes y totales quedan reservados al administrador. Las operaciones recién registradas devuelven su comprobante, sin conceder acceso al historial.



### ABM de medios de pago y tipos de gasto



Solo ADMIN puede crear (`POST`), editar nombre/estado (`PATCH /:code` con `label` y/o `active`) y eliminar (`DELETE /:code`) en `/api/payment-methods` y `/api/expense-categories`. El nombre no puede repetirse entre opciones no eliminadas y debe quedar una opción activa. La eliminación guarda `deleted: true, active: false`: desaparece de Configuración y de nuevas operaciones, sin borrar ni cambiar los códigos de movimientos anteriores. GET conserva esas referencias para resolver nombres en el historial. No se puede editar ni reactivar una opción eliminada; crear otra con el mismo nombre genera un código nuevo.



### Eliminación persistente de roles



`DELETE /api/roles/:id` es exclusivo de ADMIN. Rechaza el administrador (403), roles inexistentes o ya eliminados (404) y roles con usuarios asignados, incluidos los desactivados (409). Primero se deben reasignar desde Equipo. La baja persiste en MongoDB y se audita; los roles operativos predefinidos eliminados tampoco reaparecen por los valores de compatibilidad. Los roles eliminados no pueden editarse ni asignarse. Asignación, actualización y eliminación escriben el rol dentro de la misma transacción que el cambio correspondiente, para impedir referencias inválidas ante solicitudes concurrentes.



## Descuentos por medio de pago



PATCH `/payment-methods/:code` admite `discountEnabled` (booleano), `discountPercent` (número entre 0 y 100, hasta dos decimales) y `discountPedidosYa` (booleano, falso por defecto). Solo ADMIN, con CSRF; activar requiere porcentaje positivo. GET `/payment-methods` devuelve estos campos; si faltan, no hay descuento. Renombrar o deshabilitar conserva la configuración.



POST `/cash/sales` acepta `salesChannel: LOCAL | PEDIDOS_YA`. El descuento vigente se aplica al subtotal completo en ventas locales, pedidos web y ventas libres; Pedidos Ya queda excluido salvo que el administrador habilite `discountPedidosYa` para ese medio. La exclusión incluye todos los productos del ticket. Para clientes anteriores, omitir el canal y usar una descripción que comienza con `Pedidos Ya:` identifica ese canal. Un pedido web no admite canal Pedidos Ya. No acepta descuentos ni totales del cliente. Guarda el canal, `subtotalCents`, `discountPercent`, `discountCents` y `totalCents` neto. Redondea el descuento al centavo más cercano. La clave idempotente conserva el cobro original aunque cambie la configuración. Gastos sin descuento. Caja y reportes de ventas suman el total neto.



Al editar una venta, mantener el medio conserva su porcentaje histórico; cambiarlo aplica el descuento vigente del nuevo medio respetando el canal guardado. Editar la observación no cambia el canal. Los pedidos conservan su subtotal antes del descuento. Las ventas antiguas sin campos de descuento equivalen a 0%. El ticket muestra subtotal, descuento y total.



PATCH `/cash/expenses/:id` es exclusivo ADMIN y acepta `{revision,amountCents,description,category,paymentMethod}`. Solo permite editar gastos y pagos del turno abierto; una revisión desactualizada o una caja cerrada responde 409. Recalcula el arqueo, conserva el responsable original y registra los cambios en auditoría.


Productos: `active` controla disponibilidad para vender; `webVisible` controla visibilidad web de forma independiente (por defecto true para conservar productos existentes). El formulario admite ambos campos y PATCH `/products/:id/status` permite cambiar cualquiera de ellos. El catálogo, las fotos públicas y los pedidos web requieren producto disponible y no oculto; caja permite vender productos disponibles aunque `webVisible` sea false.

`POST /cash/close` guarda y devuelve `closingReceipt` en la misma transacción: identificación, fechas y zona horaria, responsable, totales, cantidad de ventas, pagos por código, máximos de productos por unidad de medida, gastos y arqueo. Se calcula sobre todas las ventas del turno, sin el límite de la lista visible. `GET /cash/history` (ADMIN) incluye ese comprobante para reimpresión en cierres nuevos. Es una instantánea del cierre y no se recalcula con ajustes posteriores.
