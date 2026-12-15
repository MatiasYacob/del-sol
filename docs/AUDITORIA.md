# Auditoría de operaciones

## Eventos ficticios de demostración

Desde `apps/backend`, ejecutar `node scripts/seed-audit-demo.mjs` para cargar 30 eventos con actores `DEMO_admin_lucia`, `DEMO_admin_martin` y `DEMO_admin_sofia`. Incluyen dos módulos, cinco actividades y fechas recientes y de semanas anteriores para probar filtros y paginación. Son eventos simulados con IDs ficticios, no operaciones reales ni cuentas que permitan iniciar sesión. No cambian usuarios ni empleados. La carga reconoce su marcador y no duplica una demo ya cargada.

Para quitarlos, ejecutar `node scripts/seed-audit-demo.mjs --remove`. El borrado selecciona únicamente el marcador y los actores reservados de esta demo; conserva el historial real. El script rechaza entornos de producción y bases cuyo nombre no termine en `_dev`.

## Alcance y fuente

El informe original de 2026 (Grupo0_Informe.pdf, página 9, Registro y trazabilidad de las operaciones) requiere conservar qué se hizo, cuándo y quién lo hizo. La ubicación en MySQL y la pantalla administrativa son decisiones de implementación aprobadas durante el desarrollo.

El módulo registra operaciones **confirmadas por la API**: creación y edición de usuarios y empleados, activación/desactivación, cambios de rol o vinculación y restablecimiento de contraseña. También registra creación/edición y baja/reactivación de productos, creación/edición de marcas, ingresos y egresos de stock y cambios de mínimo por local. El historial de stock permite a los roles del módulo consultar solo esos eventos; la auditoría general sigue siendo exclusiva del administrador. El alta combinada genera un evento para el empleado y otro para el usuario dentro de la misma transacción. Una edición o cambio de estado sin cambios efectivos no agrega un evento. Los cambios de rol se registran como edición con el ID anterior y posterior.

No registra solicitudes de lectura, login/logout, rechazos, errores técnicos, SQL ejecutado en Workbench ni asistentes de consola de recuperación/alta inicial. Esas fuentes requieren instrumentación adicional; este módulo no pretende ser un registro de absolutamente todo lo ocurrido. No reconstruye actividad previa.

## Instalación

En una base existente, ejecutar una sola vez `database/migrations/005_audit.sql` con una cuenta que tenga permiso CREATE, antes de usar la versión del backend que escribe auditoría. No ejecutar de nuevo el instalador limpio. Error 1142 con `CREATE command denied` significa que la conexión de Workbench no tiene ese permiso: usar una conexión administradora; no cambiar las credenciales del .env por root.

Para una base nueva vacía, `database/setup-fresh-development.sql` ya incluye la tabla: diez tablas en total y tres roles. No ejecutar 005 después. No se modificaron columnas ni relaciones de Usuario, Empleado o Rol.

El backend no crea tablas al iniciar. Si la tabla falta o no se puede escribir, la operación administrativa falla y se revierte. Esto evita confirmar un cambio que no puede auditarse.

## Capas y transacciones

| Capa | Archivo | Responsabilidad |
| --- | --- | --- |
| Interfaz | apps/frontend/src/audit/AuditPage.tsx | Filtros, paginación, detalle y estados |
| HTTP | apps/backend/src/audit/audit.controller.ts | GET y documentación Swagger; solo administrador |
| Aplicación | audit.service.ts y audit.query.ts | Validación de filtros, IDs y fechas |
| Persistencia | audit.repository.ts | SQL parametrizado de consulta |
| Escritura | audit.writer.ts | Proyección permitida y evento dentro de la transacción de negocio |

UsersService y EmployeesService llaman a writeAudit con la conexión recibida de AdministrationRepository.transaction. Si la escritura del evento falla, se ejecuta rollback de los datos y de los eventos previos de la misma operación. El actor proviene de la sesión y su acceso administrativo vuelve a comprobarse dentro de la transacción. El navegador no elige el actor ni puede insertar eventos.

## Tabla técnica auditoria_eventos

| Columna | Contenido |
| --- | --- |
| id | INT autoincremental, identidad del evento |
| fecha_ms | BIGINT UNSIGNED, instante UTC en milisegundos |
| actor_id / actor_nombre | ID y copia del nombre de acceso en el momento del evento |
| modulo / accion | Catálogos controlados por el servidor |
| registro_id | ID del usuario o empleado afectado |
| detalle | JSON con before y after de campos explícitamente permitidos |

No hay claves foráneas hacia actor o registro: el historial no depende de que esas filas continúen existiendo. El nombre histórico se conserva aunque luego se renombre la cuenta. Los índices cubren fecha/ID, actor/fecha e identificación de módulo/acción/fecha. Las búsquedas parciales con LOCATE, especialmente dentro del JSON, pueden recorrer filas; acotar fechas mejora la consulta y habrá que medir antes de escalar volúmenes grandes.

Los datos de usuario conservados son username, roleId, employeeId y active. Los del empleado son name, surname, document y phone. No se serializa el body HTTP ni las sesiones. Restablecer una contraseña solo registra la acción y el ID, con before/after nulos: nunca contraseña, hash, cookie ni token CSRF.

## Acceso desde la ventana principal

Ingresar como Administrador del Sistema y abrir **Administración → Auditoría**. La opción se oculta a los otros dos roles y ambos endpoints también rechazan esos accesos con 403. La tabla muestra fecha y hora, usuario actor, módulo, actividad, registro afectado y resultado Confirmado. Los detalles muestran valores anteriores y posteriores; no permiten editar ni eliminar eventos.

La búsqueda aplica al pulsar Buscar o Enter. Los filtros se combinan con AND: texto libre, nombre del actor, desde/hasta, módulo y tipo de actividad. El texto libre consulta nombres, códigos de módulo/acción, IDs de registro y datos permitidos del detalle. El filtro de usuario busca al que realizó la acción, no a la cuenta afectada. Hay accesos Hoy, Últimos 7 días y Este mes, y Limpiar filtros.

Se muestran diez eventos por página, más recientes primero con desempate por ID. No se carga todo el historial al navegador. Incluye carga, vacío, error, reintento y actualización manual; cancela consultas obsoletas. En móvil la tabla tiene desplazamiento horizontal dentro de su contenedor. Ver detalle mueve el foco al encabezado del panel; Cerrar detalle lo devuelve al botón de origen.

## API y fechas

- `GET /api/auditoria`: items, total, page y pageSize. Sin JSON de detalle en el listado.
- `GET /api/auditoria/:id`: evento y detail.before/detail.after; 404 si no existe.
- Ambos requieren sesión de administrador y responden Cache-Control: no-store. No existen POST, PATCH ni DELETE públicos para auditoría.

Filtros: search (máximo 100 caracteres), user (nombre parcial, máximo 50), actorId (ID exacto opcional por API), module (usuarios/empleados/productos/marcas/stock), action (crear/editar/activar/desactivar/restablecer_password/ingreso/egreso), from/to (AAAA-MM-DD), page y pageSize (1 a 50, predeterminado 10). Page no supera 1.000.000. Se rechazan campos desconocidos, parámetros repetidos como arreglos, fechas imposibles y rangos invertidos.

Las fechas corresponden a Argentina UTC-03:00. El día final es inclusivo: from=2026-12-14 y to=2026-12-14 equivalen a fecha_ms >= 2026-12-14T03:00:00Z y < 2026-12-15T03:00:00Z. La respuesta usa ISO UTC; la pantalla la presenta con America/Argentina/Buenos_Aires. Los accesos rápidos usan esa misma zona, no la del equipo del visitante.

## Pruebas y límites

Compilar backend y ejecutar `node --test test/audit.rules.test.mjs test/audit.integration.test.mjs` desde apps/backend; `npm test` ejecuta además la regresión completa. La integración requiere MySQL de desarrollo y migración 005 aplicada. Crea cuentas temporales con prefijo aleatorio y elimina únicamente sus eventos y registros; nunca ejecutarla en producción.

Se comprueban permisos en listado y detalle, caché, filtros combinados, SQL como texto literal, paginación, bordes exactos del día argentino, nombre histórico, ausencia de secretos, datos anteriores/posteriores y rollback ante fallo del evento. La integración administrativa verifica las cinco actividades y que altas revertidas no creen eventos fantasma.

La API es de solo lectura; esto no vuelve el historial inalterable frente a un administrador de MySQL o quien tenga acceso a las credenciales de escritura. Aún no se implementaron firma de eventos, exportación, limpieza automática, política de retención ni respaldo del historial. La tabla debe incorporarse al futuro módulo de backups. Los logs técnicos del servidor siguen siendo un mecanismo separado.

Verificación de esta entrega (14/12/2026): migración 005 aplicada, compilación de ambas aplicaciones y doce pruebas backend aprobadas. Recorrido real de navegador con MySQL aprobado en escritorio y móvil, incluyendo ocultamiento de Auditoría y rechazo API para el rol de ventas. Solo se usaron registros temporales y se limpiaron al finalizar.

La ampliación de productos añade proyecciones explícitas del catálogo y de stock; nunca serializa cuerpos arbitrarios. El detalle del movimiento incluye saldo anterior/posterior, cantidad, local, motivo y UUID de reintento. No purgar esos eventos sin definir también la retención de claves idempotentes. Ver PRODUCTOS-STOCK.md para bloqueos, aislamiento y alcance.
