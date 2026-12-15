# Productos y stock

## Catálogo ficticio para probar la interfaz

Desde `apps/backend`, ejecutar `node scripts/seed-products-demo.mjs` para cargar 6 marcas, 18 productos y 54 filas de stock (locales 1, 2 y 3). Todos los códigos y nombres llevan DEMO. Hay 16 productos activos, 2 dados de baja con saldo cero, y ejemplos disponibles, agotados y por debajo del mínimo. Los precios y cantidades son ficticios. Para ver las bajas, cambiar el filtro de estado a Todos o Dados de baja.

La carga usa una transacción, un bloqueo para evitar ejecuciones simultáneas y un marcador propio de auditoría. No crea cuentas: los eventos tienen el actor ficticio DEMO_carga_catalogo. Repetirla conserva los precios, cantidades y estados actuales, sin duplicar ni reiniciar los datos con los que se esté probando. Si detecta códigos reservados o una carga parcial, se detiene sin sobrescribirlos. Solo admite entornos de desarrollo con nombre de base terminado en `_dev` y los locales 1, 2 y 3 habilitados.

## Alcance y correspondencia original

Fuentes: Diagrama BD.drawio y DER Del Sol.drawio de TALLER 2026, informe final y casos de uso Administrativo de Ventas V7. Se implementan catálogo, marcas, existencias por local, mínimos, ingresos/egresos manuales y consulta de movimientos. Ventas, compras, facturación, transferencias y valorización de inventario no forman parte de esta entrega.

Se conserva el nombre **Produto**, tal como aparece en el diagrama físico. La API y la interfaz hablan de productos. No se agregan categorías, tipos, relación a proveedor, asignaciones de usuarios a locales ni una entidad Local ausentes en ese modelo físico. El informe menciona tipo y proveedor; esa diferencia queda pendiente de resolver al desarrollar las relaciones correspondientes, sin inventar columnas.

## Tablas y ajustes aprobados

| Tabla | Columnas |
| --- | --- |
| Marca | Id INT, Descripción CHAR(50), admite NULL como en el original |
| Produto | Id INT, Código CHAR(20), Nombre CHAR(100), Id_Marca INT, Precio_Minorista, Precio_Mayorista y Precio_Compra |
| Stock_Producto | Id INT, Id_Producto INT, Stock INT, Stock_Minimo INT, Local INT(1) |
| producto_estado | producto_id INT como PK/FK y activo BOOLEAN; tabla técnica |

El usuario aprobó sustituir los tres FLOAT(22,2) del diagrama por **DECIMAL(22,2)** y separar el estado en producto_estado. Los precios mantienen la nulabilidad original. Se usan autoincrementos, código único, FK a marca y producto, y unicidad de producto/local como precisiones técnicas de integridad. CHECK impide precios, saldos y mínimos negativos. No hay borrado físico en la API.

La baja lógica responde al caso de uso Cambiar estado del producto aunque el diagrama físico no tenga Estado. Solo se permite cuando no hay existencias en ningún local, incluso uno retirado de la configuración. Se conserva el producto, su marca, el stock y su historial. La reactivación permite operar de nuevo. Una edición de catálogo no cambia las existencias.

## Migración y configuración

La migración 006_products_stock.sql crea solo estas cuatro tablas en la base existente. Se ejecutó con acceso administrador, conservando las seis tablas anteriores, las identidades y los eventos demo. MySQL confirma DDL por sentencia; no repetir una migración parcial sin inspeccionar el estado. El backend no crea ni sincroniza tablas al iniciar.

El instalador setup-fresh-development.sql incorpora el esquema completo de diez tablas y tres roles para una base nueva vacía. Fue comprobado en una base temporal independiente, luego eliminada. No ejecutar 001 a 006 sobre una instalación nueva hecha con ese archivo.

STOCK_LOCALS define los valores habilitados del campo Local original, por defecto 1,2,3. Se admiten entre uno y veinte IDs distintos, enteros positivos dentro de INT. INT(1) conserva el tipo original y su ancho de presentación histórico: no limita el valor a un solo dígito. No existe una asignación de usuarios a locales; los roles habilitados trabajan sobre los locales configurados.

Al crear un producto se crean filas de Stock_Producto con saldo y mínimo cero para cada local habilitado. Un local agregado después se inicializa en cero al registrar su primer movimiento desde el producto o desde otro registro de stock. Retirar un local de STOCK_LOCALS no borra sus existencias: se sigue viendo en Todos los locales y deberá volver a habilitarse para moverlas. El control de baja incluye todos los locales persistidos.

## Precios exactos

El servidor recibe y devuelve los importes como cadenas decimales, por ejemplo "1234.56". No utiliza Number ni parseFloat para almacenar o formatear dinero. La validación acepta hasta veinte enteros y dos decimales, normaliza ceros y completa los centavos. Rechaza negativos, exponentes, miles, más decimales y números JSON que ya podrían haber perdido precisión. Vacío, ausencia o null significan precio no definido, no cero.

La pantalla admite coma o punto decimal y los envía normalizados con punto. Muestra moneda argentina mediante separación textual de miles y centavos, conservando incluso 99999999999999999999.99. Los campos vacíos se muestran como Sin precio. Todavía no se calculan impuestos, márgenes ni totales de venta.

## Transacciones, concurrencia y reintentos

ProductsRepository abre una transacción **READ COMMITTED solo para esa operación**, revalida que el actor siga activo y pertenezca a uno de los roles habilitados, y toma bloqueos en el orden actor → producto → stock. No modifica el aislamiento por defecto del pool ni el de otros módulos.

READ COMMITTED evita conservar una instantánea anterior a la espera por el bloqueo de producto. Es necesario, por ejemplo, si una baja espera a un ingreso concurrente: al obtener el bloqueo debe ver las nuevas existencias. También evita que un movimiento lea el producto como activo después de que otra operación lo haya dado de baja. La prueba de integración verifica que baja e ingreso simultáneos no puedan confirmarse ambos.

Ingresos y egresos requieren producto, local, cantidad entera positiva y motivo de hasta 200 caracteres. El servidor comprueba producto activo, rango INT y saldo suficiente antes de escribir. No existe una operación pública que reemplace directamente el saldo. El cambio de mínimo se valida por separado y conserva las existencias. No se crean compras, remitos, facturas ni movimientos de caja con una entrada manual.

Saldo y evento de auditoría se escriben con la misma conexión y transacción. Si falla el evento, ambos se revierten. Dos egresos simultáneos no pueden consumir las mismas unidades. Duplicados, falta de saldo y conflictos de bloqueo se responden con 409; entradas inválidas con 400.

Cada movimiento incluye requestId UUID v4 generado en el formulario. Bajo el bloqueo del actor, el servidor busca ese identificador en los eventos de stock de ese mismo actor. Reintentar los mismos datos devuelve el resultado confirmado con replayed=true y no cambia otra vez el saldo ni crea otro evento. Reusar la clave con datos diferentes responde 409. La garantía se limita al mismo actor y a eventos conservados; no debe purgarse el historial sin definir antes la retención de estas claves.

Si hay un error de red o un 5xx, el formulario conserva el UUID y el payload, bloquea su edición y ofrece Reintentar mismo movimiento. Un error de validación o conflicto permite corregir los datos. Antes de abandonar un intento sin confirmación e iniciar otro, el usuario debe consultar el historial. No existe una cola de movimientos sin conexión.

## Permisos y API

Gestionar Productos corresponde a Administrativo de Ventas. Se habilita también a Administrativo General y Administrador del Sistema según la jerarquía de actores del material de 2026. AuthGuard comprueba estos roles y las escrituras revalidan al actor dentro de la transacción. No se agregan roles ni se altera el permiso de administración de cuentas o de auditoría general.

| Método y ruta | Función |
| --- | --- |
| GET /api/productos/opciones | Locales habilitados |
| GET /api/productos | Catálogo paginado con búsqueda, marca y estado |
| GET /api/productos/:id | Detalle de producto y precios exactos |
| POST /api/productos | Alta, estado activo y filas de stock cero |
| PATCH /api/productos/:id | Datos originales y precios |
| PATCH /api/productos/:id/status | Baja lógica o reactivación |
| GET /api/marcas | Búsqueda paginada de marcas |
| POST /api/marcas | Alta de marca |
| PATCH /api/marcas/:id | Edición de descripción |
| GET /api/stock | Stock por producto y local |
| PATCH /api/stock/:id/minimo | Cambiar Stock_Minimo de esa fila |
| GET /api/stock/movimientos | Historial exclusivo de stock |
| POST /api/stock/movimientos | Ingreso o egreso manual idempotente |

Listados: page predeterminado 1, pageSize predeterminado 10 y máximo 50, page hasta 1.000.000. Las búsquedas son parametrizadas con LOCATE. Código y nombre admiten búsqueda parcial; marca se filtra por texto o brandId exacto en la API. Stock permite local, active y level=all/low/out. low significa Stock < Stock_Minimo; out significa Stock=0. Los filtros se combinan con AND.

Movimientos permite código/nombre, local, usuario actor, desde/hasta y actividad ingreso/egreso/editar (cambio de mínimo). Las fechas usan el mismo límite inclusivo UTC-03 de auditoría y se presentan en hora argentina. Rechaza module, actorId y cualquier parámetro ajeno a esa consulta: no expone auditoría de usuarios o empleados a los otros roles. Todas las rutas requieren sesión; escrituras además Origin y X-CSRF-Token. Las respuestas llevan Cache-Control: no-store. Swagger documenta cuerpos, tipos y filtros.

## Interfaz, capas y auditoría

Desde Operaciones → Productos y stock se accede a Productos, Stock por local, Marcas y Movimientos. La selección de marca del formulario tiene búsqueda y paginación; no se limita a las primeras diez marcas. Incluye estados de carga, error y reintento, vacío, mensajes de confirmación y controles de foco. Cada listado mantiene su identidad al cambiar de pestaña para evitar interpretar marcas como productos durante una carga. Las tablas se desplazan dentro de su contenedor en móvil.

La capa HTTP está en products.controller.ts; contratos Swagger en products.api-models.ts; validaciones en products.validation.ts; configuración en products.config.ts; reglas en products.service.ts y SQL/transacciones en products.repository.ts. Frontend separa ProductsPage, ProductForms, BrandPicker y contratos/request/formato en api.ts. Conserva la paleta y los tamaños de controles existentes.

La auditoría general incorpora módulos productos, marcas y stock, y acciones ingreso/egreso. Registra quién creó o modificó el catálogo y el estado, con proyecciones permitidas; el detalle de stock incluye producto, código, nombre, local, mínimo, cantidad, motivo, saldo antes/después y requestId. El historial de movimientos se consulta desde esa misma tabla técnica, sin inventar una nueva entidad de negocio. No se almacenan contraseñas ni tokens. La auditoría general continúa exclusiva del administrador; el historial de stock se comparte solo con los roles del módulo.

## Verificaciones y límites

La suite tiene diecisiete pruebas backend. Las nuevas cubren precisión máxima DECIMAL, campos originales y límites, locales configurables, actor revocado, permisos de los tres roles, CSRF, código duplicado, stock inicial por local, mínimo y filtros, reintentos, egresos concurrentes, baja con existencias, carrera baja/ingreso, rollback de catálogo y stock ante fallo de auditoría, paginación y Swagger. Se ejecutan con registros temporales propios y se limpian al finalizar; nunca contra producción.

El recorrido real de navegador con MySQL verifica marca fuera de la primera página, precios con coma, creación/edición, ingreso y egreso, mínimo, filtros e historial, rechazo de baja con stock, baja/reactivación, acceso del rol de ventas y escritorio/móvil sin errores JavaScript. El instalador limpio fue probado aparte. No se certifica carga productiva ni una reinstalación de dependencias mediante npm ci.

Pendientes: relación con proveedores y tipos mencionados en el informe, compras y recepciones vinculadas a comprobantes, ventas y devoluciones, transferencias entre locales, reportes de valorización, reservas de stock, edición optimista de catálogo y políticas de conservación del historial. Las ediciones simultáneas de catálogo se serializan y prevalece la última confirmada; no existe control de versión de formulario. La futura venta deberá reutilizar la regla transaccional de stock, no descontar unidades desde el navegador.
