# Control documental

Edición 1.6 — 19 de diciembre de 2026.

Manual integrado de 53 páginas, 23 capítulos y 130 apartados. Incorpora clientes y cuentas corrientes, ventas/remitos/devoluciones y caja/cierres como capítulos 15 a 17; actualiza estados, migraciones, permisos y pruebas. Conserva tecnologías con fragmentos explicados y decisiones de arquitectura.

## Verificación de software

33 pruebas backend aprobadas, cero fallos. Revisión de tipos y compilación backend/frontend correctas. Recorrido real de navegador aprobado: venta minorista, bonificaciones, cobros divididos, validación visible, reintento sin duplicados, remito MIN, búsqueda, impresión/PDF, devolución, cierre inmutable, mayorista con pago FIFO y móvil. Instalador limpio comprobado en base temporal independiente: 29 tablas, tres roles, cero usuarios; base temporal eliminada. Verificación de exclusión de la clave administrativa en todos los archivos versionables aprobada.

## Verificación documental

HTML y PDF generados de la misma fuente; índice enlazado con páginas y SHA-256. Navegación, búsqueda y móvil comprobados. Texto sin desborde horizontal en la revisión automatizada; páginas renderizadas para inspección visual. El inventario de fuentes excluye el manual y credenciales. La copia del escritorio conserva la edición anterior en historial.

## Límites

Documentos informativos, sin emisión fiscal ARCA. Pendientes compras/proveedores, presupuestos, reportes consolidados, backups administrables y despliegue productivo. Sin operación offline, pruebas de carga ni anulación de notas de crédito. No se reinstalaron dependencias con npm ci. Los ejemplos monetarios del manual son ilustrativos, no registros reales.

## Mantenimiento

Editar fuente/Manual-del-sistema.md, regenerar HTML/PDF y recalcular/verificar índice antes de publicar. Las migraciones 007 a 011 y las ocho tablas comerciales nuevas corresponden a aprobaciones del usuario; no reejecutarlas sobre una base ya migrada. Ver docs/reportes/2026-12-19-avances.md para el reporte de esta entrega.

## Cambios y validación de la edición 1.6

Integra el control de stock opcional (14.9 a 14.13), sus dos tablas técnicas, permisos, versión, auditoría, bloqueo transaccional, reactivación y límites. El estado y los avisos están restringidos a Administración → Control de stock. Las confirmaciones mayorista y minorista muestran Ver remito; el historial minorista ofrece Imprimir remito. Se corrigió el espaciado del índice para evitar una página adicional con una única explicación.

Prueba dedicada de stock opcional aprobada en una base aislada, además de las 33 generales: permisos/CSRF, versiones concurrentes, stock cero y fila ausente, devoluciones tras reactivar, compatibilidad histórica, correcciones, reintentos y rollback de configuración ante fallo de auditoría. Recorrido de navegador actualizado aprobado, incluido estado ausente en Ventas y presente en Administración. Las bases temporales fueron eliminadas. Migración 011 aplicada a desarrollo sin modificar existencias; su estado inicial fue activado y las decisiones posteriores del usuario lo pueden cambiar.

HTML y PDF sincronizados con fuente, índice por SHA-256 y páginas verificadas. La copia del escritorio conserva la edición 1.5 en historial. El manual fue actualizado por autorización expresa del usuario al cerrar esta ampliación.
