# Control documental

Edición 1.14 - 30 de diciembre de 2026.

## Alcance autorizado

El usuario aprobó la tabla técnica antes de implementar correcciones y anulaciones minoristas. Probó el módulo y el tamaño compacto de botones, y autorizó commit, push, GitHub Actions en verde y actualización posterior del manual. El software aprobó antes de integrar esta edición. El PDF tiene 111 páginas, 32 capítulos y 238 apartados.

## Evidencia de código

Referencia: 19248cbaf7c3cac15b69136147753840c7bc1649. GitHub Actions terminó en success en https://github.com/MatiasYacob/del-sol/actions/runs/52874427558. Aprobaron dependencias, tipos, compilación, cuatro bases iniciales de 45 tablas, 63 pruebas generales, una de backups/restauración, una de stock opcional y Chromium: 65 pruebas backend sin fallos. Esta evidencia corresponde al código funcional y precede al commit documental.

El primer push d97c806 completó las 65 pruebas de backend y el recorrido minorista, pero el navegador encontró la sección Administración cerrada al continuar con Backups. Se corrigió la navegación de la prueba en 19248cb y se repitió el flujo completo, sin omitir comprobaciones. Las reglas minoristas cubren entradas estrictas, versión, motivo y JSON canónico; la integración cubre precios, adición y retiro de productos, cobros, stock, permisos, concurrencia por versión, reintentos, cierre conservado, anulaciones, reportes, devoluciones bloqueadas y rollback. El modo global se prueba en otra base. Chromium revisa ventanas, vista previa, respuesta perdida sin duplicación, historial, PDF, anulación y móvil.

La suite de aplicación se ejecutó en GitHub, sin repetirla localmente. Las comprobaciones de estructura HTML, paginación, enlaces, índice y PDF del manual son documentales y no modifican la base del usuario. La cobertura específica pendiente del asistente permanece en 29.12.

Referencia histórica de la edición 1.13: ced47a6a948eaeddb55021e09beda45083bdcadb aprobó https://github.com/MatiasYacob/del-sol/actions/runs/52786512659 con 62 pruebas backend y Chromium. No se presenta esa ejecución anterior como prueba de correcciones minoristas.

## Contenido integrado

El capítulo 32 explica correspondencia con el modelo aprobado, los doce campos y claves de venta_minorista_correccion, capas y archivos, ventanas, roles, tres rutas nuevas, cálculo decimal, bloqueo de versión, huella de revisión, reintentos, stock opcional, compensaciones de caja, conservación de cierres, documento y reportes vigentes, auditorías, migración y compatibilidad de backups. Incluye fragmentos de código explicados y límites de operación.

Se actualizaron portada, contrato HTTP, migraciones, Ventas, calidad, tabla de ventanas, Backups, notas históricas de esquema, README, estado, CI y guía de base. El esquema vigente incorpora una tabla técnica, aprobada por el usuario: 45 tablas y manifiesto 015. Las copias anteriores se conservan pero no se restauran sobre esta versión. No se agregan dependencias ni se versionan credenciales.

## Verificación documental

Markdown, HTML y PDF corresponden a la edición 1.14. El índice se recalcula desde el PDF y queda vinculado al SHA-256 de la fuente. Se comprueban sus 32 capítulos y las posiciones de comienzo. Se revisan portada, índice, enlaces, búsqueda, ancho móvil, hojas de contacto y páginas renderizadas del capítulo 32. No se promete validación de impresoras reales.

El inventario excluye el propio manual, .env, secretos, copias y datos operativos. La copia vigente del escritorio se sincroniza conservando la edición anterior en historial y comprobando igualdad de archivos. El push documental tiene su propia ejecución de CI, que se revisa antes de cerrar el trabajo.

## Límites

No se implementan cambios de fecha o local originales, precios libres, anulación o corrección con devoluciones previas, reactivación de ventas anuladas, conversión automática de backups antiguos, reversión de cierres, corte histórico de reportes, emisión fiscal o reembolsos bancarios automáticos. Consultar 32.12 y los límites de los demás capítulos. Mantener separados lo aprobado, lo implementado y lo demostrado por cada prueba.
