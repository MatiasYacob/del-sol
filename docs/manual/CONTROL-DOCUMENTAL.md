# Control documental

Edición 1.4 - Productos y stock.

## Cambios integrados

Manual de 45 páginas, 20 capítulos y 106 apartados. Nuevo capítulo 14 Productos marcas y stock por local; capítulos posteriores renumerados y referencias de estado, permisos, migraciones y pruebas actualizadas. Se conserva el contenido técnico y los ejemplos de tecnologías.

La migración 006 agrega Marca, Produto, Stock_Producto y producto_estado. Se conserva la grafía y campos originales; excepciones aprobadas: precios DECIMAL(22,2) y estado técnico separado. FK, código único y producto/local único aseguran integridad. No se agregó relación a proveedor, categoría ni asignación de usuario a local. La consulta de auditoría se amplía a productos/marcas/stock; los eventos guardan solo campos permitidos.

## Evidencia de funcionamiento

Compilación y revisión de tipos backend/frontend correctas. Diecisiete pruebas backend aprobadas, incluidas precisión máxima, validaciones, roles y CSRF, egresos concurrentes, carrera entre baja e ingreso, idempotencia, rollback ante fallo de auditoría, paginación y regresión de identidad. READ COMMITTED y bloqueos evitan leer un saldo o estado anterior a una espera.

Recorrido real en navegador aprobado: marca de una segunda página, precios con coma, alta/edición, ingreso/egreso, mínimo, filtros, historial, baja con stock rechazada, baja/reactivación y móvil sin desborde ni errores JavaScript. Se comprobaron además ocultamiento del módulo para una cuenta sin rol y recuperación tras un fallo HTTP de consulta simulado; el resto del recorrido usó API y MySQL reales.

El instalador limpio fue ejecutado en una base temporal separada: diez tablas, tres roles y cero usuarios; esa base se eliminó después. La migración 006 se aplicó a la base de desarrollo conservando sus registros. Verificación final: un usuario, un empleado, treinta eventos demo de auditoría y catálogo/stock sin registros temporales. El .env y los permisos de la cuenta de aplicación se conservaron. No se incluyeron credenciales en archivos versionables.

## Verificación de la documentación

HTML y PDF generados de la misma fuente. Índice enlazado de veinte capítulos con páginas recalculadas. Búsqueda, navegación y diseño móvil comprobados; sin texto fuera de márgenes horizontales. Se renderizaron y revisaron visualmente índice y páginas del nuevo capítulo. Inventario SHA-256 de fuentes actualizado, excluyendo el propio manual.

## Límites y mantenimiento

No se ejecutó una reinstalación de dependencias con npm ci ni pruebas de carga productiva. Compras/ventas aún no están conectadas, no hay transferencias ni reservas, y la edición de catálogo no tiene control optimista. No se definió limpieza del historial: sus eventos conservan claves de idempotencia y requieren una política antes de purgarlos. No hay recuperación de transacciones sin conexión ni política de backups completa.

Editar fuente/Manual-del-sistema.md y regenerar ambas salidas, recalcular el índice y revisar antes de publicar una edición. Conservar las versiones anteriores. Auditoría y productos/stock permanecen como cambios locales pendientes de commit y push.
