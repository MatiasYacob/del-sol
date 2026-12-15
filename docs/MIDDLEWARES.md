# Middlewares del backend

La configuración explícita de middlewares se centraliza en `apps/backend/src/middlewares`.

- `setup-middlewares.ts`: punto de registro invocado desde main.ts antes de configurar el prefijo y Swagger.
- `cors.middleware.ts`: registra CORS mediante app.enableCors, conservando FRONTEND_ORIGIN y credentials=true. Solo configura el tratamiento HTTP; no modifica datos.

El procesamiento del cuerpo JSON sigue siendo el middleware incorporado de NestJS y Express. No se registra otro parser que duplique esa responsabilidad.

AuthGuard y ThrottlerGuard siguen en el módulo de autenticación porque son guards, no middlewares de Express. Swagger conserva su configuración en config/swagger.config.ts.

Para agregar un middleware explícito, definir su responsabilidad y conectarlo desde setupMiddlewares. Si depende del orden, documentar ese orden y verificar su interacción con las rutas. No agregar operaciones de base de datos ni decisiones de permisos a esta configuración.
