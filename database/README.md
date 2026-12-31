# Base de datos

## Instalación nueva en una base vacía

Para un servidor de pruebas nuevo, ejecutar `setup-fresh-development.sql` desde Workbench con una cuenta administradora. Crea del_sol_dev y directamente las 36 tablas vigentes (identidad, sesiones, auditoría, catálogo, clientes, ventas y caja), con los tres roles iniciales. No crea usuarios ni empleados y rechaza una base que ya contenga tablas.

En una base existente con identidad instalada, aplicar una sola vez `migrations/005_audit.sql` con una conexión administradora antes de usar auditoría. Agrega únicamente auditoria_eventos. Si el instalador limpio actual ya la creó, no repetir 005. La cuenta limitada del .env no necesita permiso CREATE. Detalles en [AUDITORIA.md](../docs/AUDITORIA.md).

Este camino sustituye las migraciones 001 a 012 para instalaciones nuevas. No ejecutar esa secuencia después del script limpio. Las bases anteriores siguen necesitando evaluar sus migraciones individualmente. El DDL no es atómico: ante un fallo parcial revisar el estado antes de reintentar.

Después preparar un usuario MySQL con permisos de datos sobre del_sol_dev, guardar sus credenciales en apps/backend/.env y verificar /api/health/database. Crear el administrador de la aplicación con `npm run create-admin` desde apps/backend. La cuenta MySQL y la cuenta del sistema son distintas.

## Productos y stock

En una base existente con identidad y auditoría, aplicar una vez `migrations/006_products_stock.sql` con cuenta administradora. Agrega Marca, Produto, Stock_Producto y producto_estado. Conserva el nombre Produto del diagrama original; usa DECIMAL(22,2) y estado técnico según aprobación del usuario. El instalador limpio ya incluye estas tablas: no repetir 006 después. Configurar STOCK_LOCALS (por defecto 1,2,3) sin dar privilegios DDL al .env. Ver [PRODUCTOS-STOCK.md](../docs/PRODUCTOS-STOCK.md).

## Conexión desde NestJS

El módulo `apps/backend/src/database` administra un pool mysql2 de hasta cinco conexiones. Lee DB_HOST, DB_PORT, DB_NAME, DB_USER y DB_PASSWORD del archivo local `apps/backend/.env`. No sincroniza ni crea tablas al arrancar.

`GET /api/health/database` devuelve 200 si MySQL permite consultar y 503 si la conexión falla. No devuelve credenciales ni detalles SQL. `GET /api/health` conserva la comprobación independiente de la API.

## Aplicar las migraciones en orden

1. Conectar Workbench a MySQL Community Server con una cuenta administradora.
2. Abrir `database/migrations/001_identity.sql` y revisar el esquema.
3. Ejecutar el archivo una sola vez sobre la base de desarrollo `del_sol_dev`.
4. Aplicar una sola vez `002_sessions.sql` y después `003_original_identity.sql`. La 003 corrige la identidad para respetar el modelo original de 2026, conservando los datos anteriores en tablas archivadas.
5. Verificar las entidades vigentes Usuario, Empleado y Rol, y las tablas técnicas usuario_seguridad y sesiones.

El usuario de la aplicación conserva únicamente SELECT, INSERT, UPDATE y DELETE sobre esta base. No necesita privilegios DDL. No ejecutar migraciones con credenciales de producción ni guardarlas en el repositorio.

MySQL realiza commits implícitos para DDL. El script no es una transacción atómica: ante un fallo parcial revisar las tablas existentes antes de continuar. No se utiliza IF NOT EXISTS para ocultar diferencias de esquema.

## Sesiones de autenticación

La migración 002 introduce sesiones; la 003 conserva sus registros y ajusta la clave foránea a Usuario.Id. No guarda identificadores de sesión en claro: almacena su hash y las marcas de tiempo para controlar inactividad y duración absoluta.

El módulo de autenticación usa los permisos de datos del usuario existente. Consultar `docs/LOGIN.md` para crear el primer administrador y ejecutar las pruebas. La comprobación `/api/health/database` verifica conexión, pero no sustituye la aplicación de migraciones.

## Identidad y asignaciones

El modelo vigente define un único rol mediante Usuario.Id_Rol y una referencia a Empleado mediante Usuario.Id_empleado. Las asignaciones de varios roles y locales creadas inicialmente quedan archivadas y no se utilizan. Ver [correspondencia con el original](../docs/MODELO-ORIGINAL.md).

El estado activo y las fechas se guardan en usuario_seguridad para no agregar columnas al modelo de negocio. La contraseña se almacena como hash en Usuario.Contraseña, con capacidad ampliada a 255 caracteres. El login está implementado; los permisos de clientes, ventas y caja están implementados.

Las migraciones conservan el historial. La elección de ORM y la automatización del registro de migraciones siguen pendientes; futuras herramientas deben respetar el modelo original y la migración correctiva 003.

## Ampliación comercial aprobada

Para una base existente, evaluar y aplicar en orden con una cuenta administradora las migraciones 007_clients.sql, 008_wholesale_sales.sql, 009_movement_corrections.sql y 010_complete_sales.sql. Agregan clientes y cuentas, remitos, correcciones y las ocho tablas aprobadas de minoristas, devoluciones y caja. El instalador limpio ya incorpora todo: no repetir migraciones sobre él. No ejecutar scripts a ciegas sobre tablas existentes; el DDL realiza commits implícitos.

Saldo, pagos y precios usan DECIMAL(22,2); los servicios calculan en centavos BigInt. El pool interpreta fechas en UTC. Los datos DEMO se cargan con scripts separados de desarrollo, nunca como parte de las migraciones. El número MIN de remito minorista se deriva de Venta_Minorista y no requiere otra migración. Ver capítulos 15 a 17 del manual integrado.

## Control de stock opcional

La migración 011_optional_stock.sql agrega configuracion_stock y operacion_stock, con control activado inicialmente y referencias técnicas a ventas. El instalador limpio ya incluye ambas (29 tablas). Permite al Administrador desactivar globalmente la validación y actualización de existencias sin alterar cobros ni cuentas. No repetir 011 si ya fue aplicada. Ver [operación y pruebas aisladas](../docs/CONTROL-STOCK.md).

## Proveedores y obligaciones

La migración 012_suppliers.sql crea Proveedor, Cuenta_Con_Proveedor, Factura y Pago_a_Proveedor del modelo, con DECIMAL aprobado; proveedor_estado, Nota_Credito_Proveedor y Aplicacion_Cuenta_Proveedor completan la baja lógica y la imputación de notas/pagos. Una cuenta por proveedor, múltiples facturas, pagos FIFO y excedente de notas a favor. El instalador limpio ya incluye las siete tablas (36 en total): no repetir 012 sobre él. Ver [alcance y operación](../docs/PROVEEDORES.md).

## Clave pública de MySQL

El conector actualizado admite DB_SERVER_PUBLIC_KEY_FILE como ruta a la clave pública conocida del servidor para la autenticación completa sin TLS. Obtenerla por una vía de confianza; el entorno de CI la copia directamente de su contenedor. La configuración local guarda una copia privada de configuración en un archivo .pem ignorado por Git. No habilitar recuperación arbitraria de claves ni subir el .env o claves al repositorio.

## Correcciones y anulaciones minoristas

La migración `015_retail_corrections.sql` agrega únicamente `venta_minorista_correccion`, con claves a Venta_Minorista y Usuario, versiones únicas e historial antes/después. El instalador limpio ya contiene la misma definición: 45 tablas. No repetir la migración después de una instalación limpia. En una base existente ejecutar una vez con una cuenta administradora, sobre el destino realmente activo: después de una restauración puede diferir de DB_NAME. El backend no crea tablas ni la cuenta normal recibe CREATE.

La estructura original de ventas se conserva; las correcciones actualizan los datos vigentes y conservan instantáneas, mientras que las anulaciones mantienen el registro. Las ventas con notas de crédito no admiten estas operaciones. Los backups nuevos utilizan esquema 015 e incluyen el historial; las copias anteriores se conservan pero no se restauran sobre esta estructura, sin conversión automática. Ver capítulo 32 del manual técnico.
