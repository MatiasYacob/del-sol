# Manual del Sistema Del Sol

Edición 1.8 — 24 de diciembre de 2026.

67 páginas, 25 capítulos y 156 apartados. Integra Compras y Recepción con la arquitectura por capas, tecnologías, seguridad y los módulos ya documentados. El capítulo 25 explica órdenes originales, las tres tablas adicionales aprobadas, ventanas, recepciones parciales, stock opcional, vínculo de factura, auditoría, reintentos, API, impresión y pruebas.

Abrir Manual-tecnico-Del-Sol.pdf para lectura e impresión o manual.html para navegación y búsqueda. La fuente editable está en fuente/Manual-del-sistema.md. El índice de páginas está asociado a su SHA-256. El capítulo 24 conserva la explicación de las ventanas compartidas; los capítulos de instalación, estado y calidad se actualizan a 41 tablas y 40 pruebas backend aprobadas.

El módulo distingue pedido, recepción y factura: la orden no mueve stock ni deuda; la recepción aplica el control de stock vigente; vincular una factura existente no duplica deuda ni genera pagos. Incluye ejemplos SQL y JSON explicados y los límites de la versión.

La copia del escritorio conserva la edición anterior en historial. Consultar CONTROL-DOCUMENTAL.md para evidencia y límites. No incorporar .env, contraseñas, respaldos ni datos reales al manual.
