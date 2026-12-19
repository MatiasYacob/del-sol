# Control de stock opcional

Configuración global disponible en **Administración → Control de stock**, exclusiva del Administrador del sistema. El estado inicial es activado y se conserva en MySQL. No se modifica el modelo de entidades original: la migración 011 agrega configuracion_stock y operacion_stock como tablas técnicas.

## Comportamiento

- Activado: las ventas exigen existencias y descuentan stock; las devoluciones y correcciones aplican los movimientos que corresponden.
- Desactivado: ventas minoristas y mayoristas no exigen ni modifican existencias, aunque falte la fila producto/local. Devoluciones y correcciones no mueven unidades. Las validaciones de producto activo, precios, cantidades, dinero, permisos, caja y cuentas siguen vigentes.
- Los ingresos/egresos y cambios de mínimo manuales se rechazan con un mensaje explícito cuando está desactivado. La baja de producto deja de depender de las existencias congeladas.
- El estado y los avisos de configuración se muestran únicamente en Administración → Control de stock. Solo el Administrador puede cambiarlo; los tres roles operativos pueden consultar el estado.

Cada venta conserva si afectó existencias. Las ventas históricas anteriores a la migración se consideran controladas. Devolver una venta realizada sin control no suma unidades al reactivar el modo. Una corrección realizada sin control conserva el inventario y deja esa venta fuera de posteriores ajustes automáticos de existencias; sus cantidades, remito y cuenta corriente se actualizan igualmente. Los cierres de caja no se alteran por el modo de stock.

Antes de retomar el control, revisar el inventario físico y ajustarlo mediante movimientos autorizados con el control activado. No hay reconstrucción retroactiva automática de stock: los conteos quedaron congelados durante la desactivación.

## Seguridad y concurrencia

GET /api/configuracion/stock consulta el estado y su versión. PATCH sobre la misma ruta requiere cookie, origen válido, CSRF, rol administrador y `{ enabled: boolean, expectedVersion: number }`. La transacción revalida al actor; dos cambios de la misma versión no se sobrescriben y el segundo recibe 409. No hay cambio optimista en pantalla antes de confirmar la API.

Las operaciones comerciales toman un bloqueo compartido de la configuración antes de bloquear cuenta, caja y productos. El cambio administrativo obtiene bloqueo exclusivo y espera a las operaciones iniciadas. No se utiliza caché de proceso para decidir efectos de stock. La auditoría guarda autor y estado anterior/posterior; si falla su persistencia, el cambio se revierte. Los reintentos de ventas ya confirmadas devuelven el resultado original aun si luego cambia el modo.

## Instalación y pruebas

Aplicar una vez database/migrations/011_optional_stock.sql con cuenta administradora en una base existente hasta 010. El instalador limpio incorpora ambas tablas: 29 tablas en total. No repetir 011 sobre él. La cuenta de aplicación conserva permisos de datos, sin DDL.

La prueba dedicada `npm run test:stock-mode -w @del-sol/backend` exige una base desechable del_sol_stock_test_ seguida de doce dígitos hexadecimales y STOCK_MODE_TEST_DATABASE igual a DB_NAME. Requiere esquema instalado y credenciales en el entorno. No ejecutarla en la base de trabajo: cambia un ajuste global y crea datos de prueba. Al finalizar debe descartarse exclusivamente esa base aislada. La suite general de 33 pruebas puede ejecutarse por separado con el control activado.

Verificados en una base aislada: permisos y CSRF, validación, versiones concurrentes, persistencia, ventas con stock cero y fila ausente, cobros, devoluciones, compatibilidad histórica, correcciones, reintentos y rollback de configuración por fallo de auditoría. También se verificó en navegador el botón de Administración y las confirmaciones de remitos minoristas/mayoristas.

Contenido integrado en la edición 1.6 del manual principal, tras la autorización del usuario.
