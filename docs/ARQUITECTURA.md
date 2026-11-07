# Cimientos y decisiones

## Monolito modular con tres aplicaciones

El repositorio de referencia separa panel y API. Esta base conserva ese stack y agrega un frontend público independiente. Workspaces de npm centralizan instalaciones, scripts y lockfile. `packages/ui` comparte únicamente código de presentación/contratos de tipos; no importa modelos ni secretos del servidor.

API: `app.js` ensambla middleware/rutas; `server.js` valida entorno y conecta MongoDB; `modules/` separa autenticación, catálogo/equipo, pedidos y caja; `lib.js` concentra validaciones comunes, cotización, dinero y auditoría; `models.js` define almacenamiento e índices. Para crecer, extraer servicios/repositorios por módulo manteniendo las pruebas de invariantes.

Panel: shell de navegación y sesión en `App`; cada función operativa en un módulo. Tema, errores/carga, títulos, formato de dinero, cliente HTTP y tipos compartidos. Web pública tiene su propio diseño y solo consume endpoints públicos. Sin HTML arbitrario del panel: React escapa todo texto de contenido.

## Caja y dinero

- Dinero entero en centavos, cantidades kg hasta tres decimales. Redondeo a centavo por renglón; total suma renglones. Unidad/docena exige enteros. Límites de importes y cantidad por solicitud.
- Venta guarda copia de nombre, unidad, precio y total; modificar catálogo no reescribe historia.
- Índice único parcial: solo una caja OPEN. Turno registra fecha comercial al abrir en `BUSINESS_TIMEZONE`, además de instantes UTC.
- Venta y cierre escriben `revision` de caja dentro de transacciones. Los conflictos fuerzan reintento/serialización; no puede confirmarse una venta fuera del arqueo al mismo tiempo que se cierra.
- UUID único por intención de venta y hash del payload. Reintentar la misma intención no duplica ingreso. Payload o usuario diferentes con esa clave generan 409.
- Pedido web se cobra en transacción, con índice único por orderId. Se conserva cotización al solicitar, independientemente de cambios posteriores del catálogo.
- Esperado físico = fondo inicial + ventas CASH − gastos CASH. Tarjetas/transferencias forman parte de ventas, pero no del arqueo físico. Diferencia = contado − esperado. Cierre inmutable.

## Configuración y extensibilidad

Color base/tema en `packages/ui/src/index.tsx` y hojas de estilo; logos en `frontend/public` y `panel/public`. Información comercial en singleton `Settings`; categorías provienen de productos. Zona horaria en backend por entorno. Interfaz preparada para zona Argentina y moneda ARS; si se agrega multi-moneda, parametrizar ambos lados juntos y migrar ventas explícitamente.

Ampliaciones recomendadas según necesidad real: reversas auditadas; movimientos de caja; pagos mixtos; productos con fotografía y almacenamiento autorizado; stock/pedidos con reserva; paginación con cursores; varios locales/cajas; MFA y recuperación de contraseña. Cada una requiere reglas y pruebas propias, no solo campos visuales.

## Mostrador y gastos

MOSTRADOR reemplaza CAJERO: al arrancar la API migra el nombre del rol conservando cuentas, contraseñas y referencias históricas. Los permisos se controlan en API y las respuestas financieras se proyectan explícitamente; ocultar componentes no es la protección principal. Cierre de Mostrador es conteo ciego: ingresa efectivo físico y nota, sin recibir esperado ni diferencia.

Expense es un movimiento inmutable ligado a la caja con tipo, descripción, medio, monto y responsable. Su creación escribe la misma revisión de caja que venta/cierre, en transacción e incluyendo auditoría. El arqueo descuenta solo gastos CASH; los gastos CARD/TRANSFER y su clasificación se conservan en el historial administrativo. No son retiros, anulaciones ni modificaciones de una venta.

El resumen muestra primero tarjetas de pedidos pendientes de hoy, con acciones reutilizadas de OrderBoard, botón de actualización y preferencia local para ocultar/mostrar. Mostrador no recibe ventas del turno, banner TU JORNADA ni historial.

Las ventas abiertas admiten edición auditada por ambos roles. Sale.revision evita sobrescrituras; la revisión de CashSession serializa edición/cierre. El catálogo mantiene su precio y el pedido vinculado conserva los ítems y total corregidos. QuantityPicker reutiliza presets de gramos y sumas de peso en cobro y edición.
