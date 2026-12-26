# Estado del proyecto

Actualizado el 26 de diciembre de 2026.

Implementados: autenticación y sesiones (5 horas de inactividad, 6 absolutas), usuarios/empleados/roles, auditoría, marcas, productos y stock en tres locales, zonas/subzonas, clientes y cuentas FIFO, deuda vencida y próximo vencimiento, correcciones auditadas, ventas minoristas y mayoristas, remitos digitales, devoluciones, caja/cierres, control de stock opcional, proveedores y cuentas, compras/recepción, presupuestos y reportes.

El esquema vigente tiene 44 tablas hasta 014_quotes.sql. Reportes consulta el esquema existente, sin tablas nuevas. La cuenta normal conserva permisos de datos; el backend no crea tablas al iniciar. La instalación limpia no se combina con la repetición de migraciones históricas.

Presupuestos conserva destinatario y precios cotizados, admite ventanas, edición con versión y anulación auditada, sin modificar stock, caja ni deuda. Reportes ofrece seis consultas con filtros, totales y gráficos de todo el conjunto, detalle en ventana, ExcelJS y PDF del navegador. Los saldos y existencias son actuales; el seguimiento de compras no equivale a importes facturados. Los gráficos incluyen barras, líneas y donas; el nivel de stock usa verde disponible, amarillo bajo mínimo y rojo agotado en lista, reporte y leyenda. Excel exporta datos y totales, sin gráficos incrustados.

Referencia de software: 6298b2c6ecab54c2c564955e9420663659554482. GitHub Actions terminó en success: dependencias, tipos, compilación, tres bases MySQL de 44 tablas, 45 pruebas generales, una adicional de stock y recorrido Chromium con Presupuestos y Reportes. Evidencia: https://github.com/MatiasYacob/del-sol/actions/runs/51981916163. Las pruebas completas se ejecutan después del push en GitHub; no se repiten localmente por rutina. La revisión documental se realiza por separado.

Documentación integrada: manual edición 1.9, capítulos 26 y 27, fuente editable, HTML navegable, PDF principal e índice de páginas vinculados a la misma fuente. Conserva las decisiones de arquitectura, tecnologías y fragmentos explicados.

Pendientes: backups administrables y restauración probada, asistente de consultas y despliegue productivo. También validación con usuarios, carga, TLS, secretos y monitoreo. No hay operación offline, emisión fiscal ARCA, conciliación bancaria, ganancias con costos históricos, conversión automática de presupuesto a venta ni corte histórico de stock o deudas.
