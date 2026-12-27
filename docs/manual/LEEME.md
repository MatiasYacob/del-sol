# Manual del Sistema Del Sol

Edición 1.11 - 26 de diciembre de 2026.

93 páginas, 29 capítulos y 207 apartados. El capítulo 29 integra el asistente de consultas: ventanas, menús, listas por código, nombre o CUIT, estados temporales, sesión, permisos, lectura consistente, reintentos y reutilización de precios, stock y FIFO. Conserva los capítulos anteriores y sus ejemplos de tecnologías y código.

Abrir Manual-tecnico-Del-Sol.pdf para lectura e impresión o manual.html para navegación y búsqueda. La fuente editable está en fuente/Manual-del-sistema.md y el índice en fuente/indice-paginas.json, asociado a su SHA-256. La copia versionada está en docs/manual.

El usuario probó el asistente y sus desplegables. GitHub Actions aprobó dependencias, tipos, compilación, 54 pruebas generales, una de backups/restauración, una de stock opcional y Chromium: 56 pruebas backend. Las seis pruebas específicas del asistente usan dobles; no equivalen a una integración dedicada contra MySQL ni a un recorrido propio de navegador. Consultar CONTROL-DOCUMENTAL.md y 29.12 para el alcance comprobado.

El asistente es de solo lectura y no requiere tablas, dependencias ni credenciales nuevas. No usa un modelo de IA externo ni guarda un historial permanente. El esquema sigue teniendo 44 tablas. La copia de la edición anterior del escritorio se conserva en historial; no editar directamente el PDF.

Backups mantiene sus procedimientos del capítulo 28. No incorporar copias, contraseñas, .env o claves privadas a la documentación. Preparar una restauración no reemplaza datos; activar sí cambia la base utilizada por la aplicación.
