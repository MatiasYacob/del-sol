# Control documental

Edición 1.9 - 26 de diciembre de 2026.

## Alcance autorizado

Después de publicar Reportes y verificar GitHub Actions, el usuario autorizó actualizar el manual. Esta edición integra los módulos de Presupuestos y Reportes que aún no estaban documentados, ExcelJS, gráficos nativos y colores estables del nivel de stock. Conserva los capítulos anteriores, agrega los capítulos 26 y 27 y corrige estados, instalación, versiones, contratos, pruebas e inventario. La fuente tiene 27 capítulos y 179 apartados; el PDF final tiene 78 páginas, con índice enlazado y numerado.

## Referencia y evidencia de software

Commit 6298b2c6ecab54c2c564955e9420663659554482. Verificaciones Del Sol finalizó con success en https://github.com/MatiasYacob/del-sol/actions/runs/51981916163. Aprobaron npm ci, auditoría de dependencias altas/críticas, tipos, compilación, instalación de tres bases MySQL de 44 tablas, 45 pruebas generales, una dedicada a stock opcional y recorrido Chromium. La suite contiene Presupuestos, Reportes y gráficos. La evidencia corresponde a ese código, anterior a la publicación de esta edición documental.

Las pruebas completas se ejecutan después del push en GitHub Actions y se revisan antes de dar por terminada la entrega; no se repiten localmente por rutina. La generación del manual y su revisión visual son tareas documentales independientes. No certifican carga, disponibilidad o datos ingresados por usuarios.

## Presupuestos

Se explican Presupuesto, Presupuesto_Detalle y presupuesto_estado, aprobadas en 014_quotes.sql, las FK al modelo original, estados derivados, modalidad, precios y destinatario conservados, DECIMAL y BigInt, edición con versión, idempotencia y auditoría. Se describen ventanas y API, con ejemplos comentados. Un presupuesto no modifica stock, caja ni deuda ni se convierte automáticamente en venta.

## Reportes y gráficos

Se documentan seis reportes, capas, permisos, lectura consistente, fechas argentinas, FIFO compartido, seguimiento de compras y distinción entre valores actuales y movimientos del período. Totales y gráficos se calculan sobre el conjunto anterior a la paginación. Se explican barras, líneas y donas, días con actividad, primeros diez productos, colores de stock por nombre, ExcelJS y precisión de celdas, impresión A4 horizontal, detalles en ventanas y límite de 20.000 filas. Reportes no agrega tablas.

## Verificación documental

HTML y PDF provienen de fuente/Manual-del-sistema.md. El índice incluye la huella SHA-256 de la fuente y se comprueba después de la impresión final. Se revisan navegación, búsqueda, ancho móvil y páginas renderizadas, con especial atención a portada, índice y capítulos nuevos. El inventario registra el código y las dependencias, excluyendo .env, credenciales y el propio manual. Las referencias históricas de Compras y Ventanas conservan su evidencia original y se distinguen del corte vigente.

La carpeta del escritorio conserva la edición anterior en historial. PDF, HTML, fuente, recursos, índice e inventario vigentes se sincronizan con docs/manual. No se publican datos reales, contraseñas ni respaldos.

## Límites y pendientes

Excel exporta datos y totales sin gráficos nativos incrustados. No hay corte histórico de stock/deuda, ganancias con costos históricos, envío programado, valorización, emisión fiscal ARCA o despliegue productivo. Backups administrables, restauración probada y asistente siguen pendientes. Ver 26.10 y 27.13.

## Mantenimiento

Editar la fuente, regenerar HTML/PDF, recalcular índice y revisar visualmente antes de publicar. La instalación limpia crea 44 tablas y no debe combinarse con ejecutar nuevamente 001 a 014. Reportes no requiere cambio de esquema. Mantener la evidencia de cada entrega asociada al commit efectivamente probado por GitHub.
