# Control documental

Edición 1.12 - 30 de diciembre de 2026.

## Alcance autorizado

El usuario probó el cambio de contraseña, confirmó su funcionamiento y autorizó commit, push, comprobación de GitHub Actions y actualización posterior del manual. El código se publicó y aprobó antes de integrar esta edición. El PDF tiene 98 páginas, 30 capítulos y 217 apartados.

## Evidencia de código

Referencia: 59f895070918cc9d52249db01476c43ba7ffd79d. GitHub Actions terminó en success en https://github.com/MatiasYacob/del-sol/actions/runs/52776549122. Aprobaron dependencias, tipos, compilación, pruebas con MySQL temporal, 57 pruebas generales, una dedicada a backups/restauración, una de stock opcional y recorrido Chromium. Son 59 pruebas backend. La evidencia precede al commit documental y no se atribuye a un commit distinto.

El cambio propio agrega dos pruebas de reglas y una de integración. Comprueban política, confirmación, conservación de espacios, destino exclusivo de sesión, login con hash sustituido, sesión/CSRF, límite de solicitudes, revocación, conservación de sesiones ajenas, nueva contraseña, concurrencia y rollback ante fallo de auditoría. La integración usa cuentas temporales de los tres roles; no toca las cuentas del usuario. Chromium agrega ventana, cancelación, foco, móvil, validaciones, éxito, segundo contexto revocado y nuevo login. Sus capturas de formulario se toman con los campos vacíos.

Las suites completas se ejecutaron en GitHub, sin repetirlas localmente. La revisión local de documentos utiliza sus propias comprobaciones de HTML, índice y PDF, y no modifica la base. La cobertura específica pendiente del asistente se conserva explícita en 29.12.

## Contenido integrado

Se agrega el capítulo 30 con operación, correspondencia original, archivos por capa, política de contraseña, API, sesión/CSRF, límite, transacción, revocación, login concurrente, respuestas perdidas, auditoría, pruebas y diagnóstico. Incluye fragmentos reales explicados. Se actualizan portada, seguridad, API, auditoría, calidad y tabla de ventanas, además de README, docs/ESTADO.md y docs/CI.md.

## Protección de información

Se mantienen las 44 tablas. No se agregaron migraciones, dependencias, cuentas o claves. El cambio toma el destinatario de la sesión, verifica la contraseña actual y guarda solo un hash Argon2id nuevo. La auditoría registra actor, fecha, acción y registro propio, sin formularios, hashes o tokens. El inventario excluye .env, claves, copias y datos operativos. Los ejemplos no contienen credenciales del usuario.

## Verificación documental

Fuente Markdown, HTML y PDF corresponden a la edición 1.12. Se recalcula el índice y se comprueban los 30 títulos contra la paginación final y la huella SHA-256. Se revisan portada, enlaces, búsqueda, ancho móvil y páginas renderizadas, especialmente el capítulo 30 y sus fragmentos. La copia del escritorio se sincroniza conservando la anterior en historial. El push documental tiene su propia ejecución de CI, que se revisa antes de finalizar el trabajo.

## Límites y mantenimiento

No hay recuperación por correo, segundo factor, historial de contraseñas, expiración periódica, comprobación de filtraciones o reintento que devuelva un éxito cuya respuesta se perdió. El límite de solicitudes reside en el proceso y no es un bloqueo de cuenta distribuido. Las demás sesiones detectan su revocación al consultar de nuevo; una operación comercial ya en curso puede terminar. La evaluación de seguridad y operación productiva sigue pendiente. Ver 30.10.

Editar la fuente y regenerar HTML, PDF e índice como un conjunto. Conservar la evidencia histórica de capítulos anteriores y asociar cada resultado remoto al commit realmente probado.
