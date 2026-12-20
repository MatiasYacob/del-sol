# Estado del proyecto

Actualizado el 19 de diciembre de 2026. Sustituye el resumen previo, que mezclaba estados históricos y tareas ya resueltas.

Implementados: autenticación y sesiones (5 horas de inactividad, 6 absolutas), usuarios/empleados/roles, auditoría, marcas, productos y stock en tres locales, zonas/subzonas, clientes y cuentas corrientes FIFO, deuda vencida y próximo vencimiento, correcciones auditadas, ventas mayoristas y minoristas, remitos digitales, devoluciones, caja y cierres.

El esquema de desarrollo incorpora 29 tablas. Las migraciones 007 a 010 amplían el modelo con los ajustes monetarios y las tablas aprobadas. La aplicación usa mysql2, SQL parametrizado, transacciones y bloqueos; no crea tablas al arrancar. La cuenta de aplicación conserva permisos de datos.

La interfaz de ventas muestra únicamente la operación elegida. Minoristas informa validación y confirmación junto al botón y genera remito MIN estable con impresión o PDF desde el navegador. Los documentos son informativos; no existe emisión fiscal ARCA.

Documentación integrada: manual edición 1.6 y reporte de avances del 19/12/2026. Suite backend de 33 pruebas; tipos y compilación de ambos espacios de trabajo. Las verificaciones de integración requieren MySQL y datos temporales de desarrollo.

Pendientes: proveedores, compras/recepciones, presupuestos, reportes consolidados, backups administrables, asistente, despliegue productivo. No hay operación offline, conciliación bancaria ni anulación de notas de crédito. Antes de producción: pruebas de carga, política de copias/restauración, TLS, secretos y monitoreo.

Ampliación aprobada: control de stock global opcional desde Administración, con permisos exclusivos del Administrador, versión, persistencia y auditoría. Avisos y estado solo en esa pantalla. Ventas, devoluciones y correcciones respetan el modo; movimientos manuales se bloquean al desactivarlo. Migración 011 instalada con modo inicial activado; el estado actual puede cambiar por decisión del usuario. Ambas ventas ofrecen Ver remito al terminar e impresión/PDF desde el documento. Prueba dedicada en base aislada aprobada, además de las 33 generales.

Se configura GitHub Actions con Ubuntu, Node 24, MySQL temporal, revisión de tipos, compilación, auditoría de dependencias, las 33 pruebas generales, la prueba aislada de stock y recorrido Chromium. Los informes JUnit y capturas quedan como artefactos. Las pruebas ya no requieren .env si reciben sus variables desde CI. Detalles y seguimiento en CI.md. El manual principal aún corresponde a la edición 1.6 anterior a esta automatización.
