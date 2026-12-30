# Manual del Sistema Del Sol

Edición 1.12 - 30 de diciembre de 2026.

98 páginas, 30 capítulos y 217 apartados. El capítulo 30 integra el cambio de contraseña propia: ventana, política, Argon2id, sesión, CSRF, revocación, auditoría y login concurrente. Conserva el asistente del capítulo 29, backups del 28 y los demás módulos, decisiones y ejemplos por capas.

Abrir Manual-tecnico-Del-Sol.pdf para lectura e impresión o manual.html para navegar y buscar. La fuente editable está en fuente/Manual-del-sistema.md y el índice en fuente/indice-paginas.json, asociado a su SHA-256. La copia versionada está en docs/manual.

El usuario probó el cambio de contraseña. GitHub Actions aprobó dependencias, tipos, compilación, 57 pruebas generales, una de backups/restauración, una de stock opcional y Chromium: 59 pruebas backend. El cambio propio incluye reglas, integración MySQL y recorrido de ventana, móvil y nuevo login. Consultar CONTROL-DOCUMENTAL.md para evidencia y límites. Las pruebas completas no se repitieron localmente.

No requiere tablas, migraciones o dependencias nuevas. Guardar correctamente cierra todas las sesiones de esa cuenta. No cambia la contraseña de MySQL ni de las cuentas técnicas. El esquema conserva sus 44 tablas. La copia anterior del escritorio se conserva en historial; no editar directamente el PDF.

Las limitaciones de pruebas específicas del asistente de consultas siguen documentadas en 29.12. Los procedimientos y límites de backups permanecen en el capítulo 28. No incorporar contraseñas, .env, copias o claves privadas al manual.
