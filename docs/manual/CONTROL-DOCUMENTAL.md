# Control documental

Edición 1.2 didáctica integrada — 14 de diciembre de 2026.

## Cambios de esta edición

Integración de Usuarios, Empleados y Roles en el capítulo 13 del manual principal. Actualización de arquitectura por capas, permisos, sesiones, contratos API, acceso a datos, instalación, pruebas y próximos hitos. Renumeración de capítulos posteriores y actualización del índice enlazado.

La entrega contiene 38 páginas, 19 capítulos y 97 apartados. HTML y PDF se generan de la misma fuente Markdown. La edición anterior se conserva en historial/.

## Verificación documental

Se verificaron los 19 enlaces del índice y la correspondencia con las páginas del PDF, la búsqueda y navegación HTML, y la ausencia de desbordamiento horizontal en móvil. Se renderizaron las páginas del capítulo ampliado y se revisaron visualmente portada, índice, tablas, código y pies. La comprobación de márgenes no encontró texto fuera del área horizontal prevista.

Se actualizaron el índice de páginas asociado al hash de la fuente y el inventario SHA-256 de archivos seleccionados. No se incorporaron .env, credenciales, respaldos ni datos reales de usuarios.

## Evidencia y límites

Las nueve pruebas automatizadas, compilaciones y verificaciones de interfaz citadas corresponden a la implementación del módulo de identidad realizada previamente. Esta actualización editorial no repite esas pruebas ni modifica la base de datos. Las funciones comerciales siguen pendientes y no se certifica un despliegue productivo.

Persiste la incidencia registrada: faltan README.md, package.json, package-lock.json y .gitignore en la raíz del proyecto, y .git está vacío. No se reconstruyeron durante esta tarea. Los comandos documentados desde cada aplicación se distinguen de los comandos históricos de la raíz.

## Mantenimiento

Editar fuente/Manual-del-sistema.md, regenerar HTML y PDF, recalcular el índice de páginas y revisar la salida antes de publicar otra edición. Documentar cambios del modelo original de 2026 y conservar las versiones anteriores.


## Ampliación didáctica 1.2

Se incorporaron 16 apartados en el capítulo 3 con ejemplos del código local y explicación de TypeScript, React/JSX, CSS, Vite, Node/npm, NestJS, HTTP/Swagger, configuración/CORS, MySQL, mysql2, transacciones, Argon2id/crypto, sesiones, Throttler y pruebas. Cada ejemplo identifica su archivo de origen y las omisiones. Se corrigió el escape de comillas en código en línea y la división de rutas largas en móvil. No se modificó el código de la aplicación ni la base de datos.
