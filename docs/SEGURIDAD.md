# Seguridad y despliegue

## Controles implementados

- JWT HS256 de ocho horas con issuer/audience. Cookie HttpOnly, SameSite=Strict, Secure en producción. No se usa localStorage para tokens.
- Validación del usuario activo/rol desde MongoDB en cada solicitud privada. Registro público inexistente; administrador inicial por comando local.
- Contraseñas bcrypt costo 12; no se devuelven hashes. Usuarios nuevos con mínimo 12 caracteres, máximo 72 bytes.
- CSRF HMAC ligado a la cookie y comprobación de Origin en todas las mutaciones, incluido login. Orígenes explícitos configurados por entorno; CORS con credenciales.
- Límites de tasa global/login/formularios y JSON 64 KiB. Zod strict rechaza campos extra y objetos donde se esperan IDs o valores primitivos. Sin uso de filtros Mongo suministrados por clientes.
- Helmet, sin `X-Powered-By`, respuestas privadas sin caché, errores 5xx sanitizados y requestId. Sin log de contraseñas, cookies o datos de clientes.
- Precios iniciales calculados por servidor, ajustes de precio autorizados para ADMIN/MOSTRADOR, totales recalculados en API, transacciones e índices únicos. Ediciones auditadas con control de revisión; ventas bloqueadas al cerrar caja.
- Auditoría dentro de la misma transacción para operaciones internas. No expone registro a usuarios de caja.

## Antes de producción

1. Reemplazar precios de ejemplo, completar datos reales, quitar aviso de catálogo de ejemplo y verificar los flujos con responsables del comercio.
2. MongoDB Atlas o replica set persistente con autenticación, TLS, usuario de privilegios mínimos, backups y restauración ensayada. **Compose es solo local**, sin autenticación y publicado exclusivamente en 127.0.0.1.
3. Secretos fuera de Git. Configurar `NODE_ENV=production`, JWT aleatorio, URI de producción y CORS de los sitios reales. No reutilizar secretos ni bases de pruebas.
4. Servir builds de Vite con HTTPS; proxy inverso `/api` al backend en el mismo origen que cada aplicación. Dos hosts pueden proxyear a la misma API. JWT del panel permanece en el host del panel. No usar el servidor Vite dev en producción. Configurar fallback SPA del panel a index.html.
5. Backend escucha loopback para despliegue detrás de proxy en la misma máquina. Para contenedores adaptar interfaz de escucha y red privada expresamente. No exponer Mongo al público.
6. Headers CSP de los frontends en el proxy: default-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; frame-ancestors 'none'. MUI/Emotion usa estilos inline: configurar nonce compartido o política style-src compatible. Helmet solo protege respuestas de API, no reemplaza headers del hosting estático.
7. Si hay proxy, configurar `trust proxy` con los saltos/IP realmente confiables y probar rate limiting con IP cliente; no habilitar indiscriminadamente. Para múltiples instancias usar almacén compartido de rate limits (actualmente memoria por proceso).
8. Monitorear salud, errores, expiración de sesión, límites y recursos. Hacer `npm audit` y actualizar dependencias con pruebas; el lockfile es parte del despliegue.
9. Definir política comercial y de privacidad, retención de teléfonos/pedidos y acceso a backups. No almacenar datos de tarjetas. Los medios de pago se marcan manualmente luego de comprobar recepción.

Logout elimina la cookie de ese navegador; un token previamente robado expira a las ocho horas. Desactivar usuario revoca inmediatamente su acceso por validación en DB; si se necesita revocación individual de sesiones, incorporar sesión persistida/jti. Esta base no incluye recuperación de contraseña ni MFA.

## Comprobación manual

ADMIN crea MOSTRADOR; MOSTRADOR no puede editar catálogo/configuración/usuarios ni vía API. Abrir caja, registrar efectivo/tarjeta/transferencia, comprobar esperado y cierre; reintentar mismo cobro; enviar pedido web, confirmar, cobrar y entregar; editar producto y contenido y recargar web. Revisar escritorio/móvil, teclado y estados vacíos/error. No asumir que una compilación equivale a una auditoría de seguridad.
