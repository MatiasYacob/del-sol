# Control documental

Edición 1.8 — 24 de diciembre de 2026.

## Alcance autorizado

El usuario solicitó integrar Compras y Recepción en el manual después de probar los ejemplos y publicar el módulo. Se conservan los capítulos anteriores, se agrega el capítulo 25 y se actualizan portada, matriz de avance, migraciones, pendientes, API, ventanas, pruebas, inventario e índice. El manual cuenta con 67 páginas, 25 capítulos y 156 apartados.

## Contenido incorporado

Modelo original Orden_Compra y Orden_Compra_Detalle; tablas aprobadas orden_compra_estado, Recepcion_Compra y Recepcion_Compra_Detalle. Diccionario de campos y relaciones, estados derivados y versión, edición y anulación antes de recibir, ventanas y buscadores, recepciones parciales por local, rangos INT, cálculos de pendientes, stock opcional, transacción y bloqueos, auditoría e idempotencia. Se explican los límites entre pedido, recepción y factura, el vínculo sin deuda duplicada y la impresión informativa. Incluye ejemplos SQL y JSON explicados.

Se incorporan el contador de ventanas abiertas para restaurar el desplazamiento y la corrección de foco de DocumentButton mediante useLayoutEffect. Las referencias que todavía presentaban compras como pendiente o indicaban una instalación nueva de 29 tablas se corrigen a la situación vigente. No se reescriben como actuales las evidencias históricas de ediciones previas.

## Evidencia de software

Commit de referencia: 43980458052dbf62512241d6c80c5b7cf9c4d33a. GitHub Actions, ejecución 51490978832, terminó en success. Aprobaron revisión de dependencias altas y críticas, tipos, compilación backend/frontend, instalación limpia MySQL, 39 pruebas generales, una de stock opcional y el recorrido de navegador, incluido Compras. Consulta: https://github.com/MatiasYacob/del-sol/actions/runs/51490978832.

Las pruebas de Compras cubren roles, sesión y CSRF, contratos, rangos, versión, parciales, cantidades excedidas, concurrencia, reintentos, factura ajena rechazada, vínculo sin deuda adicional, anulación y rollback ante fallo de auditoría. El navegador verifica dos locales, respuesta perdida, comprobante, impresión y móvil. También se verificó el circuito en una base temporal independiente con stock activado y desactivado; la base se eliminó al terminar.

La ejecución anterior detectó una devolución tardía del foco al cerrar un remito, que podía interrumpir la siguiente venta. Se corrigió el comportamiento y se mantuvo la comprobación. La última ejecución completa aprobó. La evidencia de CI pertenece a ese código, no a una supuesta ejecución posterior a los cambios documentales de esta edición.

## Esquema y datos de ejemplo

La migración 013 ya fue aplicada al entorno de desarrollo con conexión administradora. Crea cinco tablas y conserva las anteriores: total 41. El instalador limpio y la preparación de CI incorporan el mismo esquema. La cuenta normal mantiene permisos de datos; CREATE se utiliza solo para instalar el esquema. Error 1050 exige comprobar qué tablas existen antes de repetir, nunca borrarlas automáticamente.

Se documenta como muestra histórica la carga puntual DEMO de seis órdenes y seis recepciones: dos pendientes, dos parciales y dos completas, distribuidas entre tres locales. Al cargarlas, stock estaba desactivado y no se modificaron existencias ni deudas. Esos datos viven solo en desarrollo; no se versionaron filas ni se creó un seed reutilizable. Su estado puede variar al continuar las pruebas.

## Verificación documental

Markdown, HTML y PDF se regeneran desde la misma fuente. Se recalculan páginas e índice asociado a SHA-256 y se comprueban nuevamente tras la impresión final. Se revisan enlaces internos, búsqueda de títulos, ancho móvil y páginas renderizadas, incluidos portada, índice y capítulo de Compras. El inventario incluye código, pruebas y flujo de CI, excluye el propio manual y no lee credenciales.

## Límites

No se agregan durante esta actualización funciones nuevas ni cambios de esquema o lógica. Compras no incluye recepción sin orden, sobreentrega, sustitución de productos, devolución a proveedor, corrección o anulación de recepciones, cierre forzado de pendientes, costos o valorización. Vincular una factura confirmada no puede modificarse desde la pantalla. Los documentos no tienen valor fiscal.

Pendientes: presupuestos, reportes consolidados, backups administrables, asistente de consultas y despliegue productivo. Las pruebas no acreditan carga, disponibilidad ni compatibilidad universal con navegadores o lectores de pantalla.

## Mantenimiento

Editar fuente/Manual-del-sistema.md y regenerar manual.html y Manual-tecnico-Del-Sol.pdf. Recalcular y verificar fuente/indice-paginas.json cuando cambie la fuente. Conservar la edición anterior de la carpeta del escritorio en historial. Mantener fuera del documento y del repositorio las contraseñas, archivos privados y datos reales de operación.
