# Swagger / OpenAPI

Con el proyecto iniciado (`npm run dev` o `npm run demo`), abrir:

- **Swagger UI:** http://localhost:5174/api/docs/ (también disponible desde el frontend en el puerto 5173).
- **Contrato JSON:** http://localhost:5174/api/openapi.json.
- **Acceso directo al backend:** http://127.0.0.1:5000/api/docs/.

Los archivos de Swagger se sirven desde el backend, sin CDN ni validador externo. La documentación es pública; las operaciones privadas mantienen sus permisos y autenticación habituales.

## Probar operaciones

1. Abrir Swagger desde el panel o frontend, cuyo origen ya esté en `CORS_ORIGINS`.
2. En **Sesión → POST /auth/login**, usar `Try it out` e ingresar las credenciales de una cuenta existente. Enviar `identifier` (alias o email) y `password`; eliminar `email` del ejemplo si se usa `identifier`.
3. La cookie HttpOnly queda en el navegador y Swagger guarda el CSRF en memoria para las escrituras. Si ya hay sesión o se recarga la página, ejecutar **GET /auth/me** para recuperar el CSRF.
4. Probar el endpoint deseado. `Try it out` opera sobre la base configurada: creaciones, cambios, cobros y eliminaciones son reales. Para explorar, usar la demo temporal.
5. Ejecutar **POST /auth/logout** para salir.

Si se abre directamente en el puerto 5000, agregar ese origen exacto a `CORS_ORIGINS` y reiniciar el backend para poder escribir. No se amplían orígenes automáticamente. Un 403 también puede indicar CSRF inválido, permisos insuficientes o sector no autorizado.

## Información documentada

El contrato incluye todas las operaciones de negocio y salud: parámetros, cuerpos, respuestas, permisos, unidades, límites, paginación, revisión optimista, claves idempotentes, fotos WebP y descarga PDF. Los importes son enteros en centavos ARS. Los errores JSON contienen `message` y `requestId`, también presente en `X-Request-ID`.

| Estado | Interpretación                                                          |
| ------ | ----------------------------------------------------------------------- |
| 400    | Validación o JSON inválido                                              |
| 401    | Credenciales o sesión inválidas                                         |
| 403    | Origin, CSRF, permisos o sector no autorizado                           |
| 404    | Recurso inexistente o fuera del alcance                                 |
| 409    | Duplicado, conflicto de estado, revisión o idempotencia                 |
| 413    | Cuerpo mayor al límite admitido                                         |
| 429    | Demasiadas solicitudes; esperar los segundos de `Retry-After`           |
| 500    | Fallo interno; usar `requestId` para diagnóstico                        |
| 503    | `/health` devuelve `{ "status": "unavailable" }` sin conexión a MongoDB |

## Mantenimiento

El contrato se define en `backend/src/openapi.js`; los esquemas de producto y configuración se derivan de sus validadores Zod. Al agregar o cambiar una ruta, actualizar su operación y esquemas. `backend/test/openapi.test.js` valida OpenAPI, compara la cobertura con los routers reales y comprueba Swagger, seguridad CSRF y errores HTTP. Ejecutar `npm test` desde la raíz.

La integración utiliza los interceptores y la configuración de credenciales de [Swagger UI](https://swagger.io/docs/open-source-tools/swagger-ui/usage/configuration/). No persiste contraseñas ni tokens en almacenamiento local.
