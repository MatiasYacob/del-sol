# Manual del Sistema Del Sol

Edición 1.14 - 30 de diciembre de 2026.

111 páginas, 32 capítulos y 238 apartados. El capítulo 32 integra correcciones y anulaciones de ventas minoristas: tabla técnica aprobada, ventanas, motivo, revisión, versiones, precios históricos, cobros efectivos, stock, caja, reportes, auditoría y remito imprimible. Conserva arquitectura por capas, tecnologías y ejemplos explicados de todas las ediciones anteriores.

Abrir Manual-tecnico-Del-Sol.pdf para leer o imprimir, o manual.html para navegar y buscar. La fuente editable está en fuente/Manual-del-sistema.md. El índice de fuente/indice-paginas.json está vinculado al SHA-256 de esa fuente. La copia versionada está en docs/manual.

El usuario probó la función y el ajuste de botones. El commit 19248cbaf7c3cac15b69136147753840c7bc1649 aprobó GitHub Actions: https://github.com/MatiasYacob/del-sol/actions/runs/52874427558. Pasaron dependencias, tipos, compilación, 63 pruebas generales, una de backups/restauración, una de stock opcional y Chromium: 65 pruebas backend sin fallos. La suite completa se ejecuta en GitHub después del push; no se repitió localmente.

El esquema vigente es 015 con 45 tablas. Las copias nuevas incluyen el historial minorista; las anteriores se conservan, pero no se permite restaurarlas sobre esta estructura ni hay conversión automática. No se cambian fecha o local de la venta ni cierres anteriores. Las ventas con notas de crédito no admiten corrección ni anulación y no se reactiva una venta anulada desde este módulo.

La edición anterior del escritorio se conserva en historial. No editar directamente el PDF ni agregar .env, credenciales, copias o claves privadas. Ver CONTROL-DOCUMENTAL.md para evidencia y límites. Se mantienen pendientes despliegue productivo, carga, impresoras reales y la cobertura específica del asistente documentada en 29.12.
