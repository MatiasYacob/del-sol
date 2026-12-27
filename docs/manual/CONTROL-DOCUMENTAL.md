# Control documental

Edición 1.11 - 26 de diciembre de 2026.

## Alcance autorizado

El usuario probó el asistente y sus listas desplegables, confirmó su funcionamiento y autorizó commit, push, verificación en GitHub Actions y actualización posterior del manual. Primero se publicó el código y se confirmó el resultado verde; después se integró este contenido. El PDF tiene 93 páginas, 29 capítulos y 207 apartados.

## Evidencia de código

Referencia: e010091aa7f1fbab80f4aef15efb4280c78c59f9. GitHub Actions terminó en success en https://github.com/MatiasYacob/del-sol/actions/runs/52045058825. Aprobaron dependencias, tipos, compilación, bases MySQL aisladas, 54 pruebas generales, una dedicada a backups/restauración, una de stock opcional y recorrido Chromium. Son 56 pruebas backend sin fallos. Esta evidencia corresponde al código anterior al commit documental.

El asistente agrega seis pruebas con dobles de repositorio y conexión para CUIT exacto, validaciones, estados, sugerencias, selección, sesión, versión, reintentos, paginación, stock y gestión de la lectura READ ONLY. No se agregó una integración dedicada contra MySQL real ni una prueba específica de navegador del asistente. La validación funcional de sus ventanas y desplegables procede del usuario. Las suites de los módulos anteriores mantienen su cobertura. No se repitieron las pruebas completas localmente.

## Contenido integrado

El capítulo 29 documenta los diagramas académicos de 2026, el ajuste aprobado de CUIL a CUIT, búsqueda por nombre, arquitectura por capas, ventanas, estados, filtros y listas limitadas. Explica precios decimales, stock por local, colores, datos de cliente, saldo vencido, próximo vencimiento y FIFO compartido. Incluye rutas, permisos, transacciones de lectura, memoria temporal, versiones, reintentos, restauración, diagnóstico, límites y fragmentos de código explicados.

Se actualizaron portada, estado, API, tecnología, pendientes, calidad y cobertura de ventanas. README, docs/ESTADO.md y docs/CI.md acompañan la edición. Se conserva la evidencia histórica de los capítulos anteriores sin presentarla como una ejecución nueva.

## Protección de información

No se agregaron tablas, migraciones, dependencias o cuentas técnicas. Las conversaciones se vinculan a la sesión y residen temporalmente en memoria. Las respuestas omiten precio de compra y JSON completo de auditoría. Los términos de consulta no se envían a un servicio externo de IA. El inventario se limita a archivos de código y documentación; no lee .env, claves privadas, paquetes de backup o datos operativos.

## Verificación documental

La fuente Markdown, el HTML y el PDF corresponden a la misma edición. Se recalculó el índice con la huella SHA-256 de la fuente y se verificaron los 29 títulos de capítulo contra las páginas finales. Se revisaron enlaces del índice, búsqueda, ancho móvil, portada, páginas renderizadas y fragmentos del capítulo 29. Se corrigió un salto final que dejaba una línea aislada; la edición final tiene 93 páginas.

Estas comprobaciones del documento no ejecutan pruebas de la aplicación ni modifican la base. La copia vigente del escritorio se sincroniza con docs/manual y la edición anterior se conserva en historial. La publicación documental desencadena su propia ejecución de GitHub Actions.

## Límites y mantenimiento

El asistente es guiado y de solo lectura. No ofrece chat libre, voz, mensajería, historial permanente, operación comercial o exportación propia. Su contexto no se comparte entre procesos. Quedan por ampliar integración y accesibilidad específicas, volumen real y despliegue productivo. Ver 29.12 y 29.13; los límites de backups permanecen en 28.15.

Editar fuente/Manual-del-sistema.md y regenerar HTML, PDF e índice como un conjunto. Mantener cada resultado de CI asociado al commit realmente probado. Conservar los ejemplos y artefactos libres de secretos.
