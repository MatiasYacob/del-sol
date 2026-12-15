# Módulo de usuarios empleados y roles

Implementación autorizada por el usuario. Usa el esquema original de 2026 sin nuevas tablas ni migraciones.

## Propósito y alcance

Gestionar las cuentas y los datos del personal desde Administración → Usuarios y permisos. Incluye las pestañas Usuarios y Empleados, búsqueda, paginación, alta, consulta, edición, activación, desactivación y restablecimiento administrativo de contraseña. Los roles se consultan y seleccionan; no se crean ni modifican.

Las fuentes son Diagrama BD.drawio y Diagrama Administrador del sistema V3.pdf del material de 2026. Alta, modificación y baja por estado corresponden a Gestionar Usuario. La administración de empleados utiliza solo Nombre, Apellido, Num_Documento y Teléfono del modelo original. La protección del último administrador y el cierre de sesiones por cambios de acceso son reglas técnicas de continuidad y seguridad incluidas en la propuesta aprobada, no nuevos campos del negocio.

## Organización por capas

| Capa | Archivo o directorio | Responsabilidad |
| --- | --- | --- |
| Interfaz | apps/frontend/src/administration | Listados, formularios, mensajes y navegación |
| HTTP | users/users.controller.ts y employees/employees.controller.ts | Rutas y documentación Swagger |
| Aplicación | users/users.service.ts y employees/employees.service.ts | Validación, hash y reglas de operación |
| Persistencia | administration/administration.repository.ts | SQL parametrizado y transacciones |
| Validación | administration/validation.ts | Campos admitidos, longitudes, tipos y exclusiones |
| Seguridad | auth/roles.ts y auth/auth.guard.ts | Rol obligatorio validado en servidor |
| Caché | administration/no-store.interceptor.ts | Respuestas administrativas con Cache-Control no-store |

UsersModule y EmployeesModule importan AdministrationModule, que exporta el repositorio compartido. AppModule reúne los módulos. Los servicios no contienen consultas SQL; los controladores delegan reglas y acceso a datos.

## Modelo conservado

- Usuario.Id, Nombre, Contraseña, Id_empleado e Id_Rol.
- Empleado.Id, Nombre, Apellido, Num_Documento y Teléfono.
- Rol.Id y Descripción.
- usuario_seguridad mantiene el estado activo sin agregar columnas a Usuario.
- sesiones se utiliza para revocar accesos, no para almacenar contraseñas.

Cada cuenta tiene un único rol. La creación requiere un empleado nuevo o existente; ambas alternativas son excluyentes. La edición admite dejar Id_empleado nulo porque el modelo original permite esa relación opcional. No se agrega una unicidad de empleado por cuenta: si varias cuentas comparten empleado, editar sus datos afecta a todas esas vinculaciones.

No se realiza eliminación física de usuarios o empleados desde la API. La baja desactiva la cuenta y conserva referencias. No se agregan restricciones de documento único ni campos fuera del diagrama.

## Reglas de acceso

Solo Administrador del sistema puede consultar o modificar usuarios, empleados y el catálogo de roles. Administrativo general y Administrativo de ventas reciben 403 incluso llamando directamente a la API. La opción Usuarios y permisos se oculta para esos roles, pero la protección efectiva es el guard del backend.

El guard global verifica sesión y metadatos Roles. Para escrituras, mantiene la comprobación exacta de Origin y X-CSRF-Token. Las consultas se responden con no-store y nunca proyectan Contraseña, password_hash ni otros hashes.

Dentro de cada transacción de escritura se vuelve a comprobar que el actor siga activo y sea administrador. Esto evita confiar únicamente en los datos de sesión leídos antes de comenzar una operación concurrente.

## Protección del último administrador

Todas las escrituras administrativas bloquean primero las filas de Rol con descripción Administrador del sistema, siempre en el mismo orden. Ese bloqueo serializa los cambios del módulo sin alterar el esquema. Después se comprueba al actor y se consulta la cuenta objetivo.

Si una cuenta es el último administrador activo, el módulo rechaza con 409 su desactivación o el cambio a otro rol. Cuando hay más de uno, esas acciones se permiten. La comprobación usa lectura con FOR UPDATE dentro de la misma transacción que la escritura.

Las operaciones directas desde Workbench y otros scripts externos pueden eludir esta regla de aplicación. La protección no es un CHECK de la base ni reemplaza la administración responsable del servidor. Los scripts locales de creación de administradores siguen siendo el procedimiento de recuperación.

## Altas y edición

El alta combinada recibe datos de cuenta, rol, empleado y contraseña confirmada. Genera el hash Argon2id antes de tomar bloqueos, luego crea Empleado, Usuario y usuario_seguridad en una transacción. Si el nombre de usuario ya existe, se devuelve 409 y se revierte también el empleado creado durante el intento.

El alta con empleado existente comprueba su existencia y no crea otro legajo. También puede registrarse un empleado sin cuenta desde la pestaña Empleados y vincularlo posteriormente.

La edición de usuario modifica solo nombre de acceso, rol y referencia al empleado. Los datos de la persona se editan en Empleados. Cambiar nombre de acceso, rol o vínculo revoca las sesiones de esa cuenta. Si se modifica la propia cuenta, la interfaz solicita volver a ingresar.

La desactivación revoca sesiones. La activación no recupera sesiones anteriores: la cuenta debe autenticarse de nuevo. Un restablecimiento de contraseña actualiza el hash y elimina las sesiones en una misma transacción; no reactiva por sí solo una cuenta inactiva.

## Validación

| Dato | Regla |
| --- | --- |
| Usuario, nombre y apellido | Texto obligatorio de 1 a 50 caracteres, recortado en extremos |
| Documento | Opcional; entero positivo hasta 2147483647, según INT original |
| Teléfono | Opcional; texto de hasta 50 caracteres |
| Rol | Identificador entero de uno de los tres roles conocidos |
| Contraseña nueva | Entre 12 y 256 caracteres y confirmación idéntica |
| Página | Entero positivo, máximo 1000000 |
| Tamaño de página | De 1 a 50; la interfaz utiliza 10 |
| Búsqueda | Texto de hasta 100 caracteres |
| Estado | all, true o false para filtrar; booleano real para modificar |

Se rechazan campos desconocidos y tipos incorrectos. La búsqueda usa LOCATE con parámetros y no interpreta el texto como SQL o comodines libres. Los datos se validan en el servidor aunque el navegador también aplique restricciones.

## API

| Método y ruta | Uso |
| --- | --- |
| GET /api/usuarios | Listado con search, page, pageSize y active |
| GET /api/usuarios/:id | Detalle de la cuenta y su empleado |
| POST /api/usuarios | Alta combinada o vinculación a empleado existente |
| PATCH /api/usuarios/:id | Actualizar username, roleId y employeeId |
| PATCH /api/usuarios/:id/status | Activar o desactivar con active booleano |
| POST /api/usuarios/:id/password | Nueva contraseña y revocación; devuelve 204 |
| GET /api/empleados | Listado con búsqueda y paginación |
| GET /api/empleados/:id | Consultar empleado |
| POST /api/empleados | Crear empleado sin cuenta |
| PATCH /api/empleados/:id | Actualizar datos personales |
| GET /api/roles | Catálogo de roles originales |

Los listados devuelven items, total, page y pageSize. Las escrituras devuelven el registro sin secretos, salvo el restablecimiento que devuelve 204. Swagger describe los cuerpos y el encabezado CSRF.

Ejemplo de alta con empleado nuevo; los valores son ilustrativos y no son una cuenta predeterminada:

```json
{
  "username": "operador_ejemplo",
  "roleId": 3,
  "employee": {
    "name": "Nombre",
    "surname": "Apellido",
    "document": null,
    "phone": null
  },
  "password": "elegir-una-clave-propia",
  "confirmation": "elegir-una-clave-propia"
}
```

El ID del rol debe obtenerse de GET /api/roles: no se asume que el valor 3 pertenezca al mismo rol en todos los servidores. Para empleado existente se envía employeeId en lugar de employee. No se envían ambos.

## Interfaz

Se conserva la paleta arena y ámbar, el logo y el menú lateral. El módulo presenta dos pestañas y formularios separados para cuenta, empleado y restablecimiento. La selección de empleados existentes permite buscar y paginar, sin limitarse a los primeros registros del catálogo.

Las tablas tienen desplazamiento horizontal dentro de su contenedor en móvil y encabezados semánticos. Los botones mantienen una altura mínima de 44 px. Hay estados de carga, lista vacía, error, reintento y confirmación. La desactivación pide confirmación; la contraseña nueva permanece oculta y el formulario se desmonta al guardar o cancelar.

Una respuesta 401 devuelve al login. Un 403 se muestra como falta de permisos. No se guardan contraseñas ni datos de formularios en localStorage. La sincronización de /auth/me actualiza el usuario en memoria si cambian sus datos o rol.

## Pruebas y límites

Compilar desde apps/backend con npm run build y ejecutar:

```sh
node --test test/administration.rules.test.mjs test/administration.integration.test.mjs
```

Las pruebas de reglas cubren validación, protección del último administrador y revalidación transaccional del actor. La integración usa MySQL de desarrollo y crea cuentas temporales para comprobar permisos, CSRF, altas, edición, estado, restablecimiento, ausencia de hashes, paginación, caché y rollback por duplicados, también con dos altas concurrentes del mismo usuario. Solo elimina sus propios registros de prueba.

También se ejecuta la regresión del login. La verificación del navegador utiliza API y base reales con cuentas temporales, prueba formularios y vinculación existente, y comprueba móvil sin desborde ni errores JavaScript. No se modifican cuentas existentes durante las pruebas.

Los permisos de ventas, caja, stock y proveedores siguen pendientes hasta implementar esos módulos. No hay una pantalla para inventar permisos o roles personalizados, ni borrado de empleados, ni control de versión de formularios para resolver ediciones simultáneas: las escrituras se serializan y la última edición válida se conserva. Las copias de seguridad del caso de uso son un módulo distinto y no forman parte de esta entrega.
