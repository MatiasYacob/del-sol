# Proveedores y obligaciones — implementación para prueba funcional

La referencia es el informe final, el diagrama físico y los casos de uso de Taller 2026. Esta entrega conserva Proveedor, Cuenta_Con_Proveedor, Factura y Pago_a_Proveedor. Las excepciones aprobadas son DECIMAL(22,2), relación proveedor/facturas 1:N, proveedor_estado y las tablas Nota_Credito_Proveedor y Aplicacion_Cuenta_Proveedor. La migración 012 crea siete tablas; el instalador limpio pasa a 36.

## Acceso y pantallas

Administrador del sistema y Administrativo general pueden acceder a Operaciones → Proveedores. Administrativo de ventas no tiene acceso al menú ni a la API. Se revalida al actor dentro de las transacciones de escritura.

El listado muestra razón social, saldo con el proveedor, deuda vencida y acciones de cuenta corriente, información ampliada y edición. La baja está dentro de Editar, conserva comprobantes y solo se permite con saldo cero, sin deuda ni crédito a favor. Contactos opcionales respetan la nulabilidad original; razón social y dirección son obligatorias. El CUIT se transporta como texto dentro de BIGINT; no se implementa validación fiscal del dígito verificador.

## Cuenta corriente

- Factura recibida: aumenta la deuda; registra número (máximo 13 caracteres), importe, fecha de emisión y vencimiento. Admite múltiples facturas por proveedor y evita números repetidos dentro del proveedor.
- Pago efectuado: reduce la deuda e imputa FIFO por fecha de emisión y desempate por Id. Conserva recibo INT, fecha, medio de pago y usuario. Los códigos de Tipo_Pago son 1 efectivo, 2 transferencia, 3 tarjeta, 4 cheque y 5 otro. No se admiten pagos superiores a la deuda ni pagos con fecha anterior a las facturas que deberían cancelar.
- Nota de crédito recibida: reduce la deuda y conserva excedentes a favor. Si tiene factura de origen, debe pertenecer al proveedor y se aplica primero a ella; el resto se aplica a las otras facturas más antiguas. Una nota general se aplica FIFO.
- Saldo a favor: queda como importe disponible de las notas. Al registrar nuevas facturas se consume el crédito disponible por fecha e Id de nota sin duplicar su efecto sobre el saldo. La cuenta almacena saldo negativo; la pantalla muestra explícitamente el importe positivo a favor de la distribuidora.

Las aplicaciones se registran incrementalmente: no se reasignan movimientos históricos al ingresar un comprobante atrasado. El saldo y los pendientes mostrados corresponden al estado actual, no a un estado de cuenta reconstruido a una fecha de corte.

Las facturas vencen por su Fecha_Vencimiento, no por la regla de treinta días de clientes. Una factura con vencimiento hoy todavía no se considera vencida. Solo el importe impago de las facturas anteriores a hoy (día argentino) aparece como vencido. Los filtros se aplican antes del conteo y paginación.

## Límites explícitos

El módulo registra obligaciones y pagos ya efectuados. No realiza transferencias bancarias ni agrega egresos al módulo Caja; la pantalla de pago lo indica. La integración con Caja requiere ampliar sus orígenes y se abordará por separado. Las facturas y notas no ingresan ni descuentan mercadería: la recepción y devolución física se resolverán con Compras. No se emiten documentos fiscales ni reintegros de dinero automáticos.

Los comprobantes financieros son registros conservados sin edición o borrado desde esta pantalla. No existe carga libre de saldo inicial: las obligaciones anteriores se pueden registrar como facturas históricas. Tampoco se añaden órdenes de compra, categorías o relaciones producto/proveedor ausentes del esquema aprobado para esta entrega.

## API y consistencia

Rutas bajo /api/proveedores: listado, alta, ficha, edición, estado, movimientos paginados, aplicaciones del comprobante, facturas, pagos y notas-credito. Swagger describe cuerpos y filtros. Todos los importes son cadenas decimales y los cálculos usan centavos BigInt, incluidos -0.01 y -0.50.

Las escrituras bloquean primero al actor y luego al proveedor/cuenta. Documentos, aplicaciones, saldo y auditoría se confirman juntos; el fallo de una parte revierte todo. Cada movimiento financiero exige UUID. Un reintento del mismo actor devuelve su resultado original; cambiar proveedor, tipo o contenido con la misma identidad se rechaza. Los reintentos ya confirmados no crean otra operación aunque luego se dé de baja el proveedor.

Las notas tienen sus claves de idempotencia persistidas y los otros documentos usan la auditoría de forma equivalente a los módulos existentes. No purgar esos eventos sin una política que preserve también las identidades de reintento. Los campos adicionales de trazabilidad de facturas y pagos están en auditoría, sin inventar columnas en sus tablas originales.

## Verificación y entrega

Las dos pruebas puntuales de validación comprueban longitudes, campos admitidos, fechas, filtros y exactitud del saldo firmado. La integración añade roles, CSRF, factura repetida, pagos FIFO parciales, origen de otro proveedor rechazado, crédito remanente, aplicaciones futuras, baja/reactivación, concurrencia, límites DECIMAL, idempotencia y rollback ante auditoría fallida.

GitHub Actions ejecuta la suite completa y el recorrido de navegador. Este último cubre alta, contacto ampliado, facturas, pago, nota con respuesta perdida/reintento, saldo a favor, aplicaciones, baja rechazada con crédito, baja/reactivación y móvil. Las pruebas usan registros propios y los eliminan al finalizar.

El manual principal permanece sin cambios hasta la prueba y aprobación funcional del usuario.
