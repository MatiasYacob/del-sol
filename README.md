# Del Sol

[![Verificaciones Del Sol](https://github.com/MatiasYacob/del-sol/actions/workflows/ci.yml/badge.svg)](https://github.com/MatiasYacob/del-sol/actions/workflows/ci.yml)

Sistema de gestión para los tres locales de Distribuidora Del Sol, basado en el proyecto de Taller de Integración 2026.

## Estado

Frontend React y API NestJS con login, sesiones MySQL, gestión de usuarios y empleados, auditoría y Productos y stock (catálogo, marcas, mínimos y movimientos por local). También incluye clientes, zonas, cuentas corrientes FIFO, correcciones, ventas minoristas y mayoristas, remitos digitales, devoluciones y caja con cierres. Proveedores y obligaciones incorporan facturas, pagos FIFO, notas de crédito y saldo a favor. Compras y recepción, presupuestos y reportes con Excel, gráficos y PDF están implementados. Backups y restauración con ventanas, programación y verificación en otra base están implementados. El asistente de consultas está implementado con ventanas y listas por código, nombre o CUIT. El cambio de contraseña propia desde una ventana verifica la actual, audita y revoca todas las sesiones de esa cuenta. Caja permite imprimir arqueos provisorios y cierres conservados con todos los movimientos, desde una ventana y con PDF del navegador. El despliegue productivo sigue pendiente.

MySQL es obligatorio. NestJS y React con TypeScript están instalados; el acceso a datos utiliza mysql2 y SQL parametrizado, sin ORM. Las versiones exactas están fijadas en los package.json y package-lock.json.

## Desarrollo local

Requiere Node.js 24.13.1 o superior dentro de la rama 24 y npm. Desde la raíz del repositorio:

```sh
npm ci
npm run dev
```

- Frontend: http://127.0.0.1:5173
- Salud de la API: http://127.0.0.1:3000/api/health
- Conexión MySQL: http://127.0.0.1:3000/api/health/database
- Documentación Swagger: http://127.0.0.1:3000/api/docs

La configuración de Swagger está en `apps/backend/src/config/swagger.config.ts`.
El archivo `main.ts` la activa mediante `setupSwagger(app)` después de definir el prefijo de la API.

Detener con Ctrl+C. Para verificar tipos y compilar:

```sh
npm run typecheck
npm run build
```

La ruta de salud solo comprueba que la API responde; no comprueba conexión con MySQL.

## MySQL

Se verificó la conexión a `del_sol_dev` en MySQL Community Server 8.0.45. La instalación de XAMPP corresponde a MariaDB y no es la base elegida para este proyecto.

El módulo DatabaseModule administra conexiones mediante mysql2. El esquema vigente conserva Usuario, Empleado y Rol del modelo original, junto con catálogo, clientes, cuentas, ventas y caja: 45 tablas vigentes, incluidas las extensiones aprobadas y tablas técnicas. Para una base vacía usar el instalador limpio; para una base existente revisar las migraciones pendientes con una cuenta administradora en Workbench. Consultar [configuración y migraciones](database/README.md) y [alta del administrador](docs/LOGIN.md). El acceso a datos utiliza mysql2 y SQL parametrizado, sin ORM.

Copiar `apps/backend/.env.example` a `apps/backend/.env` y completar las credenciales locales antes de iniciar la API. Nunca subir ese archivo ni contraseñas al repositorio. La API utiliza estas variables para acceder a MySQL.

## Documentación

- [Preparación del proyecto](docs/PREPARACION.md)
- [Estado y próximos pasos](docs/ESTADO.md)
- [Pruebas automáticas con GitHub Actions](docs/CI.md)
- [Login y alta del primer administrador](docs/LOGIN.md)
- [Política de sesiones](docs/SEGURIDAD.md)
- [Correspondencia con el modelo original de 2026](docs/MODELO-ORIGINAL.md)
- [Gestión de usuarios y empleados](docs/USUARIOS-EMPLEADOS.md)
- [Auditoría de operaciones](docs/AUDITORIA.md)
- [Productos y stock](docs/PRODUCTOS-STOCK.md)
- [Control de stock opcional](docs/CONTROL-STOCK.md)
- [Proveedores y obligaciones, para prueba funcional](docs/PROVEEDORES.md)
- [Manual técnico integrado, edición 1.14](docs/manual/manual.html)
- [Reporte de avances del 19/12/2026](docs/reportes/2026-12-19-avances.md)

## Trabajo con Git

La rama principal es `main`. Trabajar en ramas por tarea e integrar mediante pull requests. Versionar documentación y migraciones junto con los cambios de aplicación.

No subir secretos, datos reales de clientes ni backups de producción. Los documentos académicos originales se conservan fuera de este repositorio.

## Verificaciones automáticas

Cada push y pull request hacia main ejecuta tipos, compilación, auditoría de dependencias, las pruebas backend y el recorrido Chromium con MySQL temporal. Revisar la pestaña Actions y el artefacto resultados-pruebas para ver los errores y las capturas. El flujo usa bases aisladas y credenciales ficticias; no se conecta al MySQL local. Ver docs/CI.md para seguir cada paso y ejecutar el flujo manualmente.

Las ventas minoristas admiten correcciones y anulaciones desde ventanas del historial: motivo, vista previa, versiones, stock y compensaciones de caja sin alterar cierres. La migración 015 agrega una tabla técnica aprobada; esquema vigente de 45 tablas y backups 015. Las copias de esquema 014 se conservan pero no se restauran sobre esta versión. Ver capítulo 32 del manual.
