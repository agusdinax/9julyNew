# 9 de Julio · Panadería y confitería

Base fullstack modular inspirada en la estructura de [pepes-napoli](https://github.com/DamborianaIvan/pepes-napoli). Implementación nueva, orientada a panadería y operación de mostrador. Mantiene React 19, TypeScript, Vite, Material UI, Node.js ESM, Express 5, MongoDB, Mongoose, JWT y bcrypt. Logo provisto por el comercio y color `#8B013F`. Ilustraciones SVG propias; no son fotografías de productos reales.

## Aplicaciones

| Carpeta        | Responsabilidad                                                    | Desarrollo                       |
| -------------- | ------------------------------------------------------------------ | -------------------------------- |
| `frontend/`    | Web pública, catálogo, pedido para retiro y consultas              | http://localhost:5173            |
| `panel/`       | Caja, listado de precios, pedidos, contenido, usuarios y auditoría | http://localhost:5174            |
| `backend/`     | API y reglas de negocio, persistencia y permisos                   | http://127.0.0.1:5000/api/health |
| `packages/ui/` | Tema MUI, tipos, cliente HTTP, formato monetario y componentes     | Compartido                       |

## Inicio local

Para explorar primero con **datos temporales**, sin configurar credenciales ni Docker:

```powershell
npm install
npm run demo
```

Web: http://localhost:5173 · Panel: http://localhost:5174. Cuenta exclusiva de demo: `preview@9julio.local` / `Preview-only-9Julio!`. La demo utiliza una base aislada y pierde sus datos al detenerse; no usarla para ventas reales. La primera ejecución descarga MongoDB. No ejecutarla junto con `npm run dev` porque usa los mismos puertos. Para conservar datos, seguir la instalación de abajo.

Requisitos: Node **22.12 o superior**, npm y MongoDB con **replica set**. Mongo standalone no soporta las transacciones necesarias para caja. Ejecutar comandos desde la raíz salvo indicación.

```powershell
npm install
Copy-Item backend/.env.example backend/.env
```

Editar `backend/.env`:

- `JWT_SECRET`: secreto aleatorio de al menos 32 caracteres. Generar: `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`.
- `ADMIN_USERNAME`: alias del administrador inicial (por defecto `admin`).
- `ADMIN_EMAIL`: email opcional del administrador inicial.
- `ADMIN_PASSWORD`: contraseña propia de 4 caracteres mínimo y 72 bytes UTF-8 máximo.
- `MONGODB_URI`: conexión local incluida en el ejemplo o un replica set/Atlas dedicado.

Iniciar MongoDB con **una** de estas opciones:

```powershell
# Opción A: Docker Desktop abierto. Volumen persistente, puerto solo loopback.
docker compose up -d --wait

# Opción B: sin Docker. Terminal separada, mantener abierta.
node scripts/dev-database.mjs
```

La opción B descarga un ejecutable oficial MongoDB en el primer uso y conserva datos en `.local/mongo`. Es una herramienta de desarrollo, no un servicio de producción. No ejecutar ambas opciones a la vez en el puerto 27017.

```powershell
npm run seed
npm run dev
```

Abrir la web en http://localhost:5173 y el panel en http://localhost:5174. Usar el administrador configurado. `seed` no sobrescribe usuarios, precios ni contenido existentes. Incluye seis productos de ejemplo: **reemplazar precios y datos antes de operar**. Eliminar `ADMIN_PASSWORD` del entorno luego de crear el administrador.

Las interfaces usan `/api` con proxy Vite local; no contienen credenciales ni URLs de bases de datos. El vínculo «Ver sitio web» se configura con `VITE_STOREFRONT_URL` en `panel/.env`; por defecto en desarrollo usa el mismo host desde el que se abrió el panel y el puerto 5173.

## Circuitos disponibles

### Acceso desde la red local

Con `backend/.env` configurado y la base inicializada, ejecutar desde la raíz:

```powershell
npm run dev:lan
```

Este comando publica web/panel en las interfaces de red, muestra las URLs y permite sus orígenes explícitos en la API. Detecta la IP al iniciar; si cambia, reiniciar el comando. La API permanece en loopback y las interfaces la consumen mediante `/api`. El enlace «Ver sitio web» utiliza el mismo host del panel en desarrollo.

Los dispositivos deben estar en la misma red y el firewall de Windows debe permitir TCP 5173/5174 para la red privada. No abrir estos puertos en el router a Internet. Es un servidor de desarrollo HTTP; para uso productivo seguir las instrucciones de HTTPS en `docs/SEGURIDAD.md`. Atlas requiere que la IP pública de esta computadora esté autorizada en Network Access; los otros dispositivos no conectan directamente a MongoDB.

1. **Precios:** ADMIN crea/edita nombre, descripción, categoría, unidad (unidad/docena/kg), precio, destacado y disponibilidad. MOSTRADOR consulta e imprime el listado. Ocultar no borra las ventas históricas.
2. **Caja:** abrir con fondo inicial → cargar productos y cantidades → seleccionar efectivo/tarjeta/transferencia → confirmar pago recibido → cierre con efectivo contado y observaciones. Una caja abierta por comercio; la puede operar cualquier persona de Mostrador o ADMIN, aunque la haya abierto otra persona. Turno puede cruzar medianoche: conserva fecha comercial de apertura en zona Argentina. Se admiten varios turnos en un día.
3. **Pedido web:** el cliente envía una solicitud con teléfono; aparece en panel. Confirmar → listo → cobrar con caja abierta → entregado. Cobrar una solicitud respeta su cotización histórica. No hay pago automático ni promesa de stock. Pedidos cobrados no se cancelan.
4. **Consultas:** formulario público → listado interno → contacto manual → marcar resuelta. WhatsApp es un enlace opcional: no envía mensajes automáticamente.
5. **Contenido:** título, descripción, aviso, dirección, horarios y contacto desde «Mi sitio web». Campos de contacto vacíos se ocultan.
6. **Equipo:** cuentas individuales ADMIN/MOSTRADOR; desactivar corta el acceso en la siguiente solicitud, aun con JWT vigente. La auditoría registra cambios y operaciones sensibles junto con responsable.

## Comprobaciones

### Menú del día

Administración, Mostrador y Cocina disponen de **Menú del día** en el panel. Elegir una fecha selecciona su semana (lunes a sábado). Se pueden editar sándwiches, calórico y light por día, marcar feriados/sin servicio y completar opciones vegetarianas, ensaladas y observaciones públicas.

**Guardar menú** conserva la planificación. Al marcar **Publicar esta semana en la web**, el guardado la hace visible cuando esa semana sea la vigente. Desmarcar y guardar la vuelve a ocultar. La web destaca el día actual y consulta las actualizaciones cada minuto o al recuperar el foco. Las semanas futuras y anteriores se conservan por separado.

**Descargar PDF** entrega la última versión guardada, en A4 horizontal con logo y grilla semanal; guardar primero si hay cambios pendientes. Las ediciones simultáneas se rechazan con un aviso para recargar, evitando sobrescribir el trabajo de otra persona. La sección planifica platos; los pedidos individuales de clientes siguen en su circuito existente.

```powershell
npm test
npm run build
# Ambas:
npm run check
```

Las pruebas de integración usan MongoDB real temporal en replica set, descargado por `mongodb-memory-server`. No tocan la base del comercio. Requieren acceso de red inicial y permiso para ejecutar el binario. GitHub Actions corre pruebas y compilación en cada push/PR. `package-lock.json` fija las dependencias; usar `npm ci` en CI/despliegue.

Ver [contrato API](docs/API.md), [arquitectura](docs/ARQUITECTURA.md) y [seguridad/despliegue](docs/SEGURIDAD.md).

Evidencia de comprobación inicial: [validación](docs/VALIDACION.md), [captura web](docs/capturas/web.jpg) y [captura del panel](docs/capturas/panel.jpg).

## Límites de esta base

Una sucursal y caja física; ARS; pedidos para retiro; un medio de pago por venta. No incluye facturación fiscal/ARCA, control de stock, pagos online, devoluciones/anulaciones de ventas, descuentos, retiros de caja, notificaciones automáticas ni contabilidad. Las ventas del turno abierto pueden editarse desde Mostrador o Administración con auditoría; una caja cerrada no admite cambios. Listados acotados documentados en API; agregar paginación para mayores volúmenes.

La configuración local no es un despliegue productivo. No se publicó ni se conectó a datos reales del comercio.

## Operación de Mostrador

Al terminar un cobro en Caja o en Pedidos, se ofrece **Imprimir ticket**. El comprobante no fiscal incluye los datos públicos del negocio configurados en «Mi sitio web», identificación y fecha de la venta, productos, cantidades, precios, subtotales, total y medio de pago. Administración también puede reimprimir desde las ventas del turno. Se abre el diálogo de impresión del navegador; cancelar o repetir la impresión no registra otro cobro. El formato compacto está pensado para papel de 80 mm (seleccionar el papel de la impresora y desactivar encabezados y pies del navegador). No reemplaza una factura.

El equipo de Mostrador comparte la misma caja, incluso si la abrió otra persona. Ve estado, productos/precios y pedidos pendientes del día; puede cobrar, operar pedidos, registrar gastos y cerrar con conteo ciego. Durante el turno, los totales y el arqueo calculado son exclusivos de administración. Al confirmar el cierre, quien lo realiza recibe el comprobante completo para imprimir. El historial de cierres sigue siendo exclusivo de administración.

Registrar gasto permite distinguir gasto diario, pago a proveedor u otro, con monto, descripción y medio de pago. Los gastos en efectivo se restan del esperado; administración consulta los registros de cajas abiertas y cerradas. Las cuentas anteriores de Caja se renombran automáticamente sin cambiar contraseñas.

### Pedidos por sector

Administración puede crear cuentas de Cocina, Cuadra, Pastelería y Sandwichería desde Equipo.
Estos perfiles solo acceden a «Pedidos por sector», con creación, edición, aceptación,
marcado como listo, finalización y retiro de pedidos de su propio sector. Mostrador y
Administración pueden operar los cuatro sectores. El nombre del cliente es opcional en todos los sectores;
todos los sectores admiten producto o menú, cantidad y descripción libre.
Los pedidos finalizados o retirados permanecen en Historial, con sus movimientos y responsables.
Cada pedido se puede imprimir individualmente desde su tarjeta, tanto en activos como
en historial. El ticket incluye sector, identificación, fecha programada, producto,
cantidad, unidad, estado, cliente (si se indicó) e indicaciones, sin precios.
El listado se filtra por sector: Pedidos activos e Historial muestran todas las fechas,
con paginación de 50 pedidos y sin filtro por día.
Son pedidos de producción independientes de los pedidos web y no requieren cobro para finalizar.

Contrato: GET /api/production-orders admite sector, view=active|history y page (50 por página).
POST /api/production-orders y PATCH /api/production-orders/:id reciben sector,
customerName, product, description, quantity y unit (`unidad`, `docena` o `kg`).
La unidad se elige al crear o editar y se muestra también en el historial y la impresión.
Si se omite al crear, se usa `unidad`; al editar sin enviarla, se conserva la existente.
Los pedidos anteriores sin unidad se muestran como `unidad`.
El sector no puede cambiarse al editar.
Al cargar un pedido, el buscador ofrece productos activos de Productos y precios
(incluidos los no visibles en la web), sin precios y con unidad, y las opciones
calórica, light, sándwiches, vegetarianas y ensaladas del menú guardado para la
fecha programada (hoy si no se indica fecha). El campo manual se habilita al elegir «Otro producto».
Los días sin servicio no ofrecen menú. «Otro producto» permite escribir un pedido
personalizado sin agregarlo al catálogo. El nombre y la unidad elegidos quedan
guardados en el pedido, aunque luego cambie el catálogo o menú semanal.
GET /api/production-orders/options admite date (YYYY-MM-DD, opcional) y devuelve
date, menu (detalle de la semana o null) y options con id, name, unit,
source (product o menu), y category para productos. No devuelve precios.
Está disponible para los perfiles con permiso de producción.
PATCH /api/production-orders/:id/status recibe status: CONFIRMED, READY, COMPLETED o CANCELLED.
Un pedido comienza PENDING; puede aceptarse o marcarse listo, y finalizarse desde READY.
CANCELLED retira cualquier pedido activo. Los pedidos cerrados no se editan ni reabren.
La API valida el sector de la sesión y bloquea el resto de las rutas privadas para estos perfiles.

Los pedidos de producción admiten `scheduledDate` (YYYY-MM-DD o null para sin fecha).
Al crear sin ese campo se asigna el día actual del comercio; al editar sin enviarlo
se conserva su fecha. Los pedidos anteriores permanecen sin fecha hasta programarlos.
GET /api/production-orders admite además scheduledDate para filtrar un día concreto.
GET /api/production-orders/summary devuelve date y sectors con pending (todos los
activos), current (activos programados para hoy, incluidos en pending) y completed
(total histórico finalizado). No cuenta cancelados; calcula sobre toda la colección,
independientemente de filtros o paginación, respetando el sector del usuario.
Las fechas de calendario se guardan sin conversión horaria; hoy usa la zona del comercio.

### Pedidos a proveedores

Todos los perfiles disponen de la sección Pedidos a proveedores. Los perfiles de
producción crean y editan solicitudes pendientes de su sector; Mostrador y Administración
pueden cargar para cualquier sector, consultar el consolidado y gestionar estados.
También existen sectores solicitantes Mostrador y Administración para sus necesidades.
Cada solicitud contiene proveedor (opcional), producto, cantidad, unidad, descripción y
prioridad Normal (0), Necesario (1) o Urgente (2). Los listados priorizan urgentes.
Estados: PENDING (por pedir), ORDERED (pedido al proveedor, activo), COMPLETED
(recibido/realizado) y CANCELLED. Solo Mostrador/Administración cambian estados:
PENDING → ORDERED → COMPLETED, o cancelación desde PENDING/ORDERED. Solo se editan
solicitudes PENDING, sin cambiar su sector. Los movimientos conservan fecha y responsable.

GET /api/supplier-orders acepta sector, status=OPEN|PENDING|ORDERED|COMPLETED|CANCELLED,
priority=0|1|2 y page. Devuelve items y total, 50 por página. OPEN incluye PENDING y ORDERED.
GET /api/supplier-orders/summary devuelve totals y sectors: pending, active (ORDERED),
urgent (prioridad 2 en pendientes/activos) y completed; cuenta todos los registros,
independientemente de filtros y paginación y respetando el sector de la sesión.
POST /api/supplier-orders y PATCH /api/supplier-orders/:id reciben sector, supplier,
product, quantity, unit, description y priority. PATCH /api/supplier-orders/:id/status
recibe status. Todas las escrituras requieren sesión, origen permitido y CSRF.
Marcar como pedido registra una compra gestionada por el personal; no envía mensajes
ni realiza compras automáticamente al proveedor.

### Fotos del catálogo

En Productos y precios, Administración puede agregar hasta seis fotos al crear o editar un producto, elegir la portada y quitar fotos. Se comprimen antes de subirlas y se validan nuevamente en el servidor: WebP, lado máximo de 1200 px y hasta 250 KB por imagen. MongoDB conserva los binarios en ProductImage, separados de los listados; las copias de seguridad deben incluir esta colección. El catálogo muestra un carrusel con carga diferida y caché. Las imágenes nuevas no se guardan hasta confirmar Guardar producto.

El listado permite combinar búsqueda por nombre, categoría y estado (activos/inactivos), ajustar precios, activar/desactivar y eliminar con confirmación. La eliminación conserva ventas y pedidos históricos y retira las fotos. Mostrador puede consultar, filtrar e imprimir; las modificaciones son exclusivas de Administración.

En Tu equipo se puede crear una cuenta con alias y email opcional, o usar Editar acceso para asignar un alias a una cuenta existente. Las cuentas anteriores conservan el ingreso por email hasta que se les asigne un alias. El login acepta ambos, sin distinguir mayúsculas.

### Ticket de cierre de caja

Al confirmar el cierre se abre la impresión de un comprobante interno  fecha comercial, apertura y cierre con hora, responsable, total vendido, número de ventas, medios de pago, productos más vendidos y cantidades (por unidad de medida, incluyendo empates), gastos y arqueo completo. Las ventas libres suman al total pero no compiten como productos. El resumen corresponde a la caja que se cierra, incluso si el turno cruza medianoche; no acumula otros turnos del mismo día.

Seleccionar papel, escala 100 % y desactivar encabezados y pies del navegador. Si se bloquea o cancela la impresión, usar Reimprimir ticket; el cierre ya quedó guardado. Administración puede reimprimir nuevos cierres desde el historial. El comprobante conserva los valores del momento del cierre, aunque luego se registren ajustes administrativos. Los cierres anteriores a esta función no tienen comprobante guardado.

### Documentación interactiva de las APIs

Swagger está disponible en http://localhost:5174/api/docs/ y el contrato OpenAPI en http://localhost:5174/api/openapi.json al iniciar el proyecto. Incluye endpoints, permisos, parámetros, respuestas y errores. Ver [uso de Swagger](docs/SWAGGER.md) para iniciar sesión y probar operaciones con CSRF.
