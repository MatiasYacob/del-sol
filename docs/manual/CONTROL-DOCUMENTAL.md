# Control documental

Edición 1.13 - 30 de diciembre de 2026.

## Alcance autorizado

El usuario probó la impresión de arqueo y cierre de caja, confirmó su funcionamiento y autorizó commit, push, verificación en GitHub Actions y actualización posterior del manual. El código aprobó antes de integrar esta edición. El PDF tiene 103 páginas, 31 capítulos y 225 apartados.

## Evidencia de código

Referencia: ced47a6a948eaeddb55021e09beda45083bdcadb. GitHub Actions terminó en success en https://github.com/MatiasYacob/del-sol/actions/runs/52786512659. Aprobaron dependencias, tipos, compilación, 60 pruebas generales, una de backups/restauración, una de stock opcional y Chromium. Son 62 pruebas backend sin fallos. La evidencia precede al commit documental.

La impresión de caja agrega dos pruebas de reglas y una de integración: precisión de agregados, caja vacía, permisos, cierre conservado, trece movimientos y lectura sin escrituras. La integración usa MySQL temporal y comprueba acceso propio y administrativo, sesión, respuesta sin caché, cierre y reimpresión sin efectos. Chromium comprueba diez filas paginadas y trece impresas, ventana y móvil, arqueo, cierre, botón posterior, ocultación del fondo y PDF multipágina. Los registros pertenecen solo a la prueba y se eliminan al finalizar.

La suite completa se ejecutó en GitHub, sin repetirla localmente. La revisión del manual usa comprobaciones propias de HTML, índice y PDF y no modifica la base. La cobertura específica pendiente del asistente permanece en 29.12.

Referencia histórica del capítulo 30: el cambio de contraseña del commit 59f895070918cc9d52249db01476c43ba7ffd79d aprobó https://github.com/MatiasYacob/del-sol/actions/runs/52776549122 con 59 pruebas backend y Chromium. Esa ejecución no se presenta como una prueba nueva del código de impresión.

## Contenido integrado

El capítulo 31 documenta operación de ventanas, correspondencia con el caso de uso original, importes y medios, archivos por capa, API, permisos, snapshot READ ONLY, resumen de cierre, precisión, movimientos completos, impresión multipágina y límites. Incluye fragmentos de código explicados. Se actualizaron portada, API, Caja, calidad, tabla de ventanas, README, docs/ESTADO.md y docs/CI.md.

Se mantienen las 44 tablas y no se agregan credenciales o dependencias. El documento utiliza datos autorizados y omite identificadores técnicos de reintento. El nombre del operador se consulta desde su ficha actual; los totales del cierre se conservan en Resumen_Cierre. No se promete una copia histórica del nombre de usuario.

## Verificación documental

Markdown, HTML y PDF corresponden a la edición 1.13. Se recalculó el índice y se verificaron los 31 títulos contra la paginación final y el SHA-256 de la fuente. Se revisaron portada, enlaces, búsqueda, ancho móvil y páginas renderizadas, especialmente el capítulo 31. Se ajustó únicamente el espaciado del índice impreso para que sus 31 entradas y explicación quepan en una página legible.

El inventario excluye .env, credenciales, claves privadas, copias y datos operativos. La copia vigente del escritorio se sincroniza conservando la edición anterior en historial. El push documental tiene su propia ejecución de CI, revisada antes de finalizar el trabajo.

## Límites y mantenimiento

El documento es interno, no fiscal. No registra quién imprimió, no archiva cada PDF ni incorpora conteo por denominaciones, firmas digitales o envíos automáticos. Una reimpresión puede tener otra fecha de consulta. El libro se consulta desde la base y no reconstruye cambios realizados por fuera de la API. La validación con impresoras y papel reales permanece pendiente. Ver 31.8.

Editar la fuente y regenerar HTML, PDF e índice como un conjunto. Conservar la evidencia de cada entrega asociada al commit probado y mantener los ejemplos libres de secretos.
