# Control documental

Edición 1.10 - 26 de diciembre de 2026.

## Alcance autorizado

El usuario probó la creación de backup y la restauración preparada sin modificar datos activos. Después autorizó commit, push, verificación en GitHub Actions y actualización del manual. Esta edición agrega el capítulo 28 y actualiza portada, estado, tecnología, API, diagnóstico, pendientes, calidad e inventario. Conserva los capítulos anteriores y sus referencias históricas. El PDF tiene 86 páginas, 28 capítulos y 194 apartados.

## Evidencia de código

La referencia es 4d53715049f1e1b422fe6d4eb99680d39b5cee89. GitHub Actions terminó en success en https://github.com/MatiasYacob/del-sol/actions/runs/52036106065. Aprobaron dependencias, tipos, compilación, instalación de cuatro bases iniciales de 44 tablas, 48 pruebas generales, una dedicada a backups/restauración, una de stock opcional y recorrido Chromium. Son 50 pruebas backend aprobadas. Esta evidencia es anterior al commit documental de la edición.

La prueba nativa verifica copia, preparación, precisión DECIMAL, permisos, mantenimiento, respaldo previo, activación, sesiones invalidadas, base anterior conservada y recuperación por CLI sin login operativo. La de navegador verifica ventanas, creación, progreso, detalle, descarga, configuración, importación y móvil. Una ejecución detectó Completada antes de finalizar mantenimiento; otra, la etiqueta del textarea Motivo. Se corrigieron ambos comportamientos y se conservaron las comprobaciones. Las pruebas completas se ejecutaron en GitHub, sin repetir la suite localmente.

## Contenido integrado

Relación con los casos de uso de 2026, ausencia de nuevas tablas, cuentas técnicas limitadas, variables privadas, paquetes .dsbackup, compresión y firma, custodia separada de clave, importación, preparación y activación en dos fases. Ventanas, API, auditoría, programación, retención, límites, interrupciones, destino activo persistido, seguimiento de los asistentes locales y recuperación sin login. Incluye fragmentos de código y comandos explicados, sin valores privados reales.

La preparación no reemplaza la base activa. La activación requiere una decisión administrativa explícita y conserva la anterior, con una copia de seguridad previa cuando el origen está disponible. DDL no se presenta como una transacción reversible con ROLLBACK. La activación real se probó en CI; la prueba del usuario en desarrollo se detuvo en la preparación verificada.

## Protección de información

Credenciales técnicas, clave privada, copias y configuración local permanecen fuera del repositorio. Los ejemplos no contienen cuentas o contraseñas reales. La cuenta habitual conserva permisos de datos; no se transforma en una cuenta DDL. Las cuentas técnicas tienen alcance de aplicación y familia de recuperación, sin privilegios globales ni GRANT OPTION. La compresión y la firma no cifran el paquete; archivo, clave y configuración requieren almacenamiento privado y copia separada.

## Verificación documental

Fuente Markdown, HTML y PDF se regeneran juntos. Se recalcula el índice y se comprueba la huella SHA-256 de la fuente después de la impresión final. Se revisan enlaces, búsqueda, ancho móvil, portada, índice y páginas renderizadas, en especial el capítulo 28. El inventario incluye el código y pruebas nuevas, excluye el propio manual y no lee .env o respaldos. La copia anterior del escritorio se conserva en historial y los archivos vigentes se sincronizan con docs/manual.

## Límites

El formato actual admite el esquema 014 de 44 tablas InnoDB. No hay cifrado de archivo, almacenamiento externo automático, copias incrementales, binlogs para recuperación a una transacción, alta disponibilidad o certificación de tiempos con grandes volúmenes. Las bases candidatas y anteriores no se eliminan automáticamente. Un servidor nuevo necesita recuperar también clave y configuración. Asistente y despliegue productivo siguen pendientes. Ver 28.15.

## Mantenimiento

Editar fuente/Manual-del-sistema.md, generar HTML y PDF, recalcular y revisar el índice antes de publicar. Mantener cada resultado de CI asociado al commit efectivamente probado. La revisión documental no equivale a ejecutar de nuevo las pruebas de la aplicación ni a activar una copia sobre los datos del usuario.
