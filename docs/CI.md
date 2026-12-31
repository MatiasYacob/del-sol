# Pruebas automáticas con GitHub Actions

El flujo está en `.github/workflows/ci.yml`. Se ejecuta con cada push, con pull requests hacia main y manualmente con Run workflow. Usa una máquina nueva Ubuntu 24.04, Node.js 24.13.1, MySQL 8.0.45 como servicio temporal y Chromium instalado por Playwright.

## Cómo seguir una ejecución

1. Abrir https://github.com/MatiasYacob/del-sol/actions.
2. Elegir **Verificaciones Del Sol** y la ejecución del commit que interesa.
3. Abrir el trabajo **Compilación, MySQL y navegador**.
4. Cada paso muestra sus comandos, salida, duración y resultado. Si falla, expandir el paso rojo.
5. En el resumen se muestra una tabla de comprobaciones; en **Artifacts → resultados-pruebas** se pueden descargar los XML JUnit y las capturas/PDF de prueba. Se conservan siete días.

Para ejecutarlo manualmente: Actions → Verificaciones Del Sol → Run workflow → elegir rama → Run workflow.

## Qué hace cada paso

| Paso | Comando o acción | Motivo |
| --- | --- | --- |
| Descargar código | actions/checkout | Probar el commit publicado o la integración de una pull request |
| Preparar Node | actions/setup-node | Ejecutar la versión acordada y reutilizar la caché de paquetes npm |
| Instalar | npm ci | Instalar lo fijado en package-lock.json en un entorno limpio |
| Auditoría | npm audit --audit-level=high | Fallar ante avisos altos o críticos conocidos en las dependencias |
| Tipos | npm run typecheck | Comprobar contratos TypeScript de frontend y backend |
| Compilar | npm run build | Generar ambos proyectos y comprobar su construcción |
| Preparar MySQL | node scripts/ci/setup-databases.mjs | Instalar el esquema real y un usuario con permisos de datos |
| Backend | npm run test:ci -w @del-sol/backend | Ejecutar la suite general y generar backend.xml |
| Backups y restauración | npm run test:backups:ci -w @del-sol/backend | Probar recuperación real en otra base y generar backups.xml |
| Stock opcional | npm run test:stock-mode:ci -w @del-sol/backend | Probar el cambio global en otra base y generar stock-mode.xml |
| Chromium | npx playwright install --with-deps chromium | Instalar el navegador y bibliotecas que requiere Linux |
| Pantallas | npm run test:e2e -w @del-sol/frontend | Recorrer ventas, remitos, devoluciones, caja, Administración y vista móvil |
| Resultados | upload-artifact y scripts/ci/summary.mjs | Guardar evidencia y mostrar el resumen incluso si una prueba falla |

## Separación de datos

Se crean cuatro bases iniciales dentro del contenedor de MySQL de ese trabajo:

- del_sol_ci: suite general.
- del_sol_stock_test_000000000001: prueba que cambia globalmente el control de stock.
- del_sol_ci_browser: recorrido del navegador.
- del_sol_backup_ci: prueba aislada de backups y restauración; crea candidatas limitadas a su familia y las elimina al finalizar.

Se instala el mismo SQL de instalación limpia, adaptando únicamente los nombres de destino. Se comprueban las 44 tablas vigentes, incluidos Compras y Presupuestos; Reportes y backups no agregan tablas. El instalador prepara cuentas técnicas de CI sin privilegios globales y con permisos de recuperación limitados al prefijo de su base aislada. La cuenta de aplicación tiene SELECT, INSERT, UPDATE y DELETE; la cuenta administradora se utiliza solo en la preparación. Las contraseñas del YAML son ficticias y exclusivas del servicio temporal: no corresponden al MySQL del usuario ni a producción. El contenedor se descarta al terminar el trabajo.

Las pruebas reciben configuración mediante variables de entorno. test-env.mjs conserva la posibilidad de leer el .env local para el desarrollo, pero no exige ese archivo en GitHub ni reemplaza variables ya definidas. No se sube ningún .env al repositorio.

## Qué cubre el navegador

Login real, activación/desactivación de stock desde Administración, estado ausente en Ventas, apertura de caja, líneas de productos, cantidades/descuentos, validaciones, cobros divididos, respuesta perdida con reintento, remitos minoristas y mayoristas y su botón final Ver remito, búsqueda e impresión/PDF, devolución, cierre conservado y tamaño móvil. El script crea datos ficticios y elimina sus registros al terminar; por cambiar un ajuste global, rechaza la base habitual de desarrollo. No depende de Microsoft Edge ni de rutas de Windows.

## Mantenimiento y límites

Si una prueba falla, los siguientes pasos normales se detienen y la ejecución queda roja. Los resultados disponibles y el resumen se intentan publicar igualmente. La ejecución detecta fallos; corregirlos sigue siendo tarea de desarrollo. Los filtros de retención no almacenan una base de datos ni credenciales locales como artefactos.

Las acciones están fijadas por SHA. El token del trabajo tiene solo contents:read y checkout no conserva credenciales. Las pull requests usan pull_request, no pull_request_target. El flujo no publica la aplicación ni despliega cambios. Tampoco configura reglas de protección de rama: un check rojo no impide por sí solo un push o merge si GitHub no tiene esa regla habilitada.

La auditoría de npm depende del registro disponible y puede detectar nuevos avisos con el tiempo. Al preparar esta entrega se corrigieron Vite a 8.3.7 y cross-spawn a 7.1.2; no se ejecutó un arreglo forzado de todas las dependencias. Playwright está fijado a 1.66.1 en el lockfile.

El manual integrado edición 1.10 agrega backups, recuperación, cuentas técnicas y ventanas a la arquitectura, CI y módulos anteriores. El procedimiento acordado ejecuta las pruebas completas después del push en GitHub y verifica que terminen en verde; no las repite localmente por rutina.

El recorrido del navegador también comprueba Proveedores: alta y datos ampliados, factura, pago, nota recibida con reintento, saldo a favor aplicado a facturas nuevas, aplicaciones y baja/reactivación. Las pruebas específicas del backend cubren permisos, concurrencia y reversión financiera.

La conexión MySQL reciente fija la clave pública del servidor. CI obtiene public_key.pem directamente del contenedor creado por el trabajo y comunica su ruta en DB_SERVER_PUBLIC_KEY_FILE. La cuenta de aplicación, los tests y el instalador usan esa clave conocida; no se permite recuperar una clave arbitraria desde la red. La clave y el .env local no se versionan.

## Referencia de Reportes y gráficos

El commit 6298b2c6ecab54c2c564955e9420663659554482 aprobó la ejecución https://github.com/MatiasYacob/del-sol/actions/runs/51981916163: 45 pruebas generales, una dedicada a stock y el recorrido de Chromium. Incluye contratos, integración y ventanas de Presupuestos; Reportes verifica filtros, fechas argentinas, FIFO, permisos, lectura sin efectos, precisión de Excel y gráficos del conjunto anterior a la paginación. El navegador descarga el Excel completo, imprime todas las filas y comprueba gráficos plegables y ancho móvil. Los cambios documentales posteriores se verifican en su propio push.

## Referencia de Backups y restauración

El commit 4d53715049f1e1b422fe6d4eb99680d39b5cee89 aprobó https://github.com/MatiasYacob/del-sol/actions/runs/52036106065: 48 pruebas generales, una dedicada a stock y otra a backups/restauración, más Chromium. Se verifican paquetes completos y modificados, claves, límites, permisos, idempotencia, mantenimiento, copia previa, precisión DECIMAL, sesiones invalidadas, base anterior conservada y recuperación por CLI sin login operativo. El navegador comprueba ventanas, creación, progreso, descarga, configuración, importación y móvil.

Una ejecución previa detectó publicación de Completada antes de salir de mantenimiento; se corrigió el orden. Otra detectó la etiqueta del textarea Motivo; se la asoció explícitamente al campo. Las comprobaciones se mantuvieron. La evidencia de código precede a la actualización del manual, que se publica después con su propia ejecución.

## Referencia del Asistente de consultas

El commit e010091aa7f1fbab80f4aef15efb4280c78c59f9 aprobó https://github.com/MatiasYacob/del-sol/actions/runs/52045058825: dependencias, tipos, compilación, 54 pruebas generales, una de stock opcional, una de backups/restauración y Chromium. Son 56 pruebas backend. El asistente agrega seis pruebas con dobles de repositorio y conexión para validaciones, CUIT exacto, estados, sugerencias, selección autorizada, sesión, versiones, reintentos, paginación y gestión de la lectura READ ONLY. El usuario verificó sus ventanas y buscadores. No se agregó una integración dedicada del asistente contra MySQL real ni un recorrido específico de navegador; no atribuirle esa cobertura a los tests existentes de otros módulos. La suite completa se ejecuta en GitHub después del push.

## Referencia del cambio de contraseña propia

El commit 59f895070918cc9d52249db01476c43ba7ffd79d aprobó https://github.com/MatiasYacob/del-sol/actions/runs/52776549122: dependencias, tipos, compilación, 57 pruebas generales, una de stock opcional, una de backups/restauración y Chromium. Son 59 pruebas backend. Las reglas comprueban política, confirmación, espacios y rechazo de destinos ajenos; simulan además un login cuyo hash fue sustituido. La integración usa cuentas temporales de los tres roles, comprueba sesión y CSRF, límite, revocación, concurrencia, nuevo login y rollback ante fallo de auditoría. El recorrido change-password.flow.mjs se ejecuta al final, porque revoca las sesiones del usuario de prueba: valida ventana, cancelación, foco, móvil, errores, mensaje de éxito, revocación de un segundo contexto y reingreso. Las capturas se toman con los campos vacíos. La suite completa se ejecutó en GitHub, sin repetirla localmente.

## Referencia de impresión de caja

El commit ced47a6a948eaeddb55021e09beda45083bdcadb aprobó https://github.com/MatiasYacob/del-sol/actions/runs/52786512659: dependencias, tipos, compilación, 60 pruebas generales, una de backups/restauración, una de stock opcional y Chromium; 62 pruebas backend. Dos pruebas de reglas y una de integración cubren precisión con importes grandes, caja vacía, propiedad, acceso administrativo, resumen de cierre guardado y lectura completa sin efectos. cash-documents.flow.mjs comprueba diez filas en pantalla y trece en comprobante, arqueo provisorio, cierre definitivo, botón posterior al cierre, móvil, ocultación del fondo y PDF de varias páginas. Las filas de prueba y su turno se eliminan al finalizar. Las suites completas se ejecutan en GitHub después del push, sin repetirlas localmente.

## Referencia de correcciones y anulaciones minoristas

El commit 19248cbaf7c3cac15b69136147753840c7bc1649 aprobó https://github.com/MatiasYacob/del-sol/actions/runs/52874427558: dependencias, tipos, compilación, cuatro bases iniciales de 45 tablas, 63 pruebas generales, una de backups/restauración, una de stock opcional y Chromium. Son 65 pruebas backend. Se incluyen reglas y transacciones minoristas, vista previa sin escrituras, precio histórico, productos agregados o retirados, reintentos, versión antigua, permisos, caja cerrada, compensaciones por medio, anulación, reportes, devoluciones bloqueadas, efectivo y rollback. El stock opcional comprueba corrección sin existencias inventadas y seguimiento al cambiar solo la nota. Chromium recorre ventanas, revisión, respuesta perdida, historial, PDF, anulación y móvil. El primer recorrido detectó una transición a Backups con Administración cerrado; la prueba ahora abre su sección antes de buscar el botón, y se volvió a ejecutar el conjunto completo. La revisión documental de HTML, PDF e índice es independiente y no repite la suite de la aplicación localmente.
