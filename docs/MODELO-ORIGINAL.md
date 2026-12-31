# Correspondencia con el modelo original de 2026

La fuente es `TALLER 2026/Diagramas/Diagrama de Base de datos/Diagrama BD.drawio`. Las migraciones 001 y 002 forman parte del historial; la 003 corrige el esquema sin reescribirlas.

## Entidades de negocio

| Entidad | Columnas del modelo que utiliza el sistema |
|---|---|
| Usuario | Id, Nombre, Contraseña, Id_empleado, Id_Rol |
| Empleado | Id, Nombre, Apellido, Num_Documento, Teléfono |
| Rol | Id, Descripción |
| Marca | Id, Descripción |
| Produto | Id, Código, Nombre, Id_Marca, Precio_Minorista, Precio_Mayorista, Precio_Compra |
| Stock_Producto | Id, Id_Producto, Stock, Stock_Minimo, Local |

Usuario.Nombre es el identificador del login. El nombre y apellido de la persona corresponden a Empleado. Cada Usuario tiene una única referencia Id_Rol y una referencia Id_empleado; ya no se utiliza una relación de varios roles. Los identificadores son INT, como indica el diagrama.

El diagrama no especifica el tipo de Descripción de Rol; se utiliza CHAR(50). Los identificadores tienen autoincremento y Usuario.Nombre es único para evitar ambigüedad al autenticar.

## Ajuste técnico de contraseña

El campo se llama Contraseña como en el modelo, pero utiliza VARCHAR(255) ASCII binario en lugar de CHAR(50), porque el hash Argon2id no cabe en 50 caracteres. No se guardan contraseñas en texto original. Este ajuste fue informado al usuario antes de preparar la migración.

## Tablas técnicas

- `usuario_seguridad`: estado activo y fechas, separados de las columnas del modelo de negocio.
- `sesiones`: identificadores protegidos y tiempos del login. Su clave foránea apunta a Usuario.Id.
- `auditoria_eventos`: historial de operaciones confirmadas con proyecciones sin secretos.
- `producto_estado`: baja lógica de Produto sin agregar campos al modelo de negocio.

## Productos y stock: decisiones aprobadas

Se conserva incluso la grafía `Produto` del diagrama físico. El usuario aprobó `DECIMAL(22,2)` en los tres precios, en lugar del FLOAT original, y la tabla técnica de estado. Se mantienen columnas, longitudes, nulabilidad y cantidades INT restantes. Se agregan autoincrementos, FK e índices únicos de código y producto/local como precisiones técnicas de integridad. No se inventan categorías, relación a proveedor, entidad Local ni asignaciones de usuarios a locales. Los valores habilitados del campo Local original se configuran con STOCK_LOCALS, por defecto 1,2,3. Detalles, discrepancias con el informe y reglas en [PRODUCTOS-STOCK.md](PRODUCTOS-STOCK.md).

La respuesta de la API conserva `roles` como arreglo de cero o un elemento por compatibilidad con el frontend. Esto no representa una relación de varios roles. `locales` se devuelve vacío hasta implementar el modelo correspondiente; no se presupone una asignación de usuarios a locales ausente en el modelo original.

## Migración de los datos existentes

Detener los procesos de desarrollo y ejecutar una sola vez `database/migrations/003_original_identity.sql` en Workbench con una cuenta administradora. El procedimiento comprueba longitudes, identificadores y exactamente un rol por usuario antes de crear tablas. No resuelve automáticamente situaciones ambiguas.

Se conservan Id, nombre de acceso, hash, rol, estado y fechas del administrador, además de sus sesiones. El campo de nombre disponible en el esquema anterior se copia a Empleado.Nombre sin adivinar un apellido. Apellido queda como cadena vacía y documento/teléfono quedan nulos hasta completar el legajo real. No se pierden datos: el registro anterior permanece archivado.

Las tablas anteriores se renombran con el prefijo `legacy_` y el sufijo `_003`, incluidas las asignaciones y locales añadidos previamente. La aplicación deja de utilizarlas. Estos archivos de transición no constituyen el modelo de negocio vigente. No borrar las tablas archivadas hasta validar el acceso y decidir una política de conservación; contienen información sensible, incluidos hashes y sesiones anteriores.

DDL en MySQL no se revierte con ROLLBACK. Si se interrumpe la ejecución, revisar el estado antes de repetir. Una vez aplicada la migración, comprobar preservación y estructura, ejecutar las pruebas de login y reiniciar `npm run dev`.

## Ampliación técnica de correcciones minoristas

El usuario aprobó antes de implementar la estructura de `venta_minorista_correccion` en `015_retail_corrections.sql`. Es una tabla técnica adicional, no una entidad atribuida al diagrama original. Referencia Venta_Minorista.Id y Usuario.Id; conserva versiones, estado corregida/anulada, motivo, instantáneas, solicitud, efectos, editor, fecha y UUID. La versión original es 0 implícita. No reemplaza las entidades mayoristas ni las cuentas corrientes. Se conservan fecha, local, creador y solicitud de alta minorista; los cobros y cierres anteriores no se reescriben. La migración lleva el esquema a 45 tablas y el formato de backup a 015. Ver capítulo 32 del manual para alcance, límites y evidencia de CI.
