# Verificación de la base

Comprobaciones ejecutadas sobre una base temporal, sin datos reales del comercio.

- `npm test`: 13 pruebas de integración, todas aprobadas. MongoDB real 7.0.14 en replica set de una instancia; se valida API completa con Supertest, no una imitación en memoria del repositorio.
- Casos: protección de datos internos, roles, Origin/CSRF, IDs inválidos, precio del servidor, solicitudes malformadas, apertura única concurrente, ventas sin caja, idempotencia, unidades enteras, medios de pago, precios históricos, cobro único de pedido, transiciones, cierre concurrente con venta, arqueo y resumen persistido, desactivación y caja compartida de Mostrador, productos ocultos y límites monetarios.
- `npm run build`: TypeScript estricto y producción Vite para frontend/panel. Panel dividido en módulos de carga diferida.
- `npm audit`: cero vulnerabilidades reportadas al verificar las dependencias instaladas. No equivale a una auditoría integral ni garantiza ausencia de vulnerabilidades futuras.
- Navegador: acceso del administrador de prueba; solicitud web recibida en panel; consulta recibida; apertura con $10.000; venta en efectivo de $4.800; esperado $14.800; cierre contado $14.800 y diferencia $0; edición del aviso comercial reflejada al recargar la web.
- Diseño inspeccionado en escritorio y a 390 px de ancho, tanto web como panel. Capturas corresponden a la demo, con contenido y operaciones de prueba.

No verificado: despliegue público/HTTPS con proxy real, infraestructura productiva/backup, carga sostenida, accesibilidad exhaustiva y ejecución de GitHub Actions en un remoto. Se entregan configuración e instrucciones; no se publicó el proyecto.

Actualización Mostrador: pruebas de redacción de datos en API, acceso denegado a historial/gastos/consultas, pedidos pendientes del día en horario argentino, caja compartida, gastos clasificados e idempotentes, conciliación y gasto concurrente con cierre. Verificación visual en demo: tarjetas de pedidos al inicio, ocultar/ver, refresh, gasto a proveedor desde Mostrador y cierre de caja abierta por administración sin revelar esperado/diferencia.

Edición de ventas y pesos rápidos: 15 pruebas de integración aprobadas, incluyendo edición compartida, precios de catálogo intactos, totales por medio de pago, auditoría antes/después, conflicto de revisión, bloqueo de caja cerrada, sincronización del pedido y edición concurrente con cierre. Las pruebas usan una base temporal aislada.

Reportes administrativos: 17 pruebas de integración aprobadas. Se verifican gastos con caja abierta/cerrada, cierre intacto, permisos de administrador, idempotencia, fechas inválidas, límites de período, zona horaria, paginación sin truncar totales y combinación de gastos de caja y administrativos. Datos de prueba en MongoDB temporal, sin ventas ni gastos ficticios en Atlas.
