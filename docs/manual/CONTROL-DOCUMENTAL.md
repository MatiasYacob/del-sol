# Control documental

Edición 1.7 — 23 de diciembre de 2026.

## Alcance aprobado

Actualización autorizada por el usuario después de implementar y revisar las ventanas. Manual integrado de 58 páginas, 24 capítulos y 144 apartados. La fuente editable, el HTML y el PDF se regeneran juntos. Se agregan referencias en los capítulos 5 y 13 a 17 y el capítulo 24 completo; se actualizan portada, estado de proveedores, referencia a integración continua y enlace desde README.

## Cambios documentados

Ventanas de nuevo y edición de proveedores, clientes, zonas, subzonas, productos, marcas, empleados y usuarios; información ampliada; cuentas corrientes; movimientos de stock y mínimo; restablecimiento de contraseña; detalle de Auditoría; apertura, detalle y cierre de Caja; remitos e impresión. En cuentas de clientes: pago, saldo inicial y modificación o anulación de movimientos. En cuentas de proveedores: factura, pago, nota de crédito y aplicaciones.

Se explican el componente Modal compartido, dialog nativo y portal, foco y teclado, cancelación sin propagación a la ventana inferior, desplazamiento y adaptación móvil, bloqueo al guardar, errores, confirmaciones y límites. La vista de cierre de Caja sustituye el detalle dentro de la misma ventana. Los formularios de cuentas corrientes abren una ventana secundaria y vuelven a la cuenta al cerrarse.

## Evidencia de software

Código de referencia publicado: cac07d8668274037b361c09f3dbe464c5b8ae8a5. GitHub Actions, ejecución 51227466667, terminó con success: revisión de dependencias, tipos, compilación backend/frontend, preparación MySQL, pruebas generales, stock opcional y navegador. Consulta: https://github.com/MatiasYacob/del-sol/actions/runs/51227466667. Esta evidencia corresponde al código de ventanas y sus recorridos, antes de esta actualización documental.

Las pruebas de navegador se adaptaron a las nuevas ventanas: apertura y confirmación de Caja se seleccionan por separado; se cierran los formularios de proveedores antes de continuar. El fallo intermedio de selector ambiguo se corrigió y la última ejecución completa aprobó.

Comprobaciones locales adicionales con respuestas simuladas en 1440 y 390 píxeles: apertura, edición, zona asociada, errores, bloqueo durante envío, Escape, retorno del foco y permanencia de la cuenta al cerrar una ventana secundaria. No modificaron MySQL. La prueba de PDF incluyó remitos minoristas y mayoristas de 65 líneas, con última línea presente y listado excluido. No se atribuye a estas comprobaciones cobertura de integración de todos los permisos.

## Verificación documental

HTML y PDF generados desde la misma fuente. Índice con páginas y huella SHA-256 recalculado y comprobado después de regenerar. Enlaces internos, búsqueda de títulos y ancho móvil revisados. PDF renderizado para inspección visual, con revisión de la portada, el índice y el capítulo de ventanas. Inventario actualizado de fuentes del proyecto; excluye credenciales y el propio manual.

## Límites y continuidad

La edición 1.7 documenta el cambio de presentación y no modifica esquema, API, permisos, FIFO ni reglas financieras. Proveedores está implementado para obligaciones y crédito; compras y recepción física siguen pendientes. También quedan presupuestos, reportes consolidados, backups administrables y despliegue productivo. Los documentos comerciales siguen siendo informativos sin emisión fiscal ARCA.

No se certificaron carga, disponibilidad, lectores de pantalla específicos ni navegadores antiguos. Cerrar formularios puede descartar datos no confirmados; ante una respuesta incierta debe recuperarse el mismo intento o revisarse el historial antes de registrar otra operación. Los datos y ejemplos del manual son ilustrativos.

## Mantenimiento

Editar fuente/Manual-del-sistema.md, regenerar manual.html y Manual-tecnico-Del-Sol.pdf y verificar fuente/indice-paginas.json. Los estilos compartidos están en apps/frontend/src/components/modal.css y el comportamiento en Modal.tsx. Los estilos de impresión están en sales.css. Conservar las ediciones anteriores del escritorio en historial. No incluir secretos ni información real de operación.
