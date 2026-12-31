-- #==========# INSTALACIÓN LIMPIA DE DESARROLLO #==========#
-- Abrir en Workbench con una cuenta administradora del servidor de pruebas.
-- Solo sirve para una base sin tablas; no borra ni reemplaza datos existentes.
-- Este archivo sustituye la secuencia histórica 001 a 004 en instalaciones nuevas.
-- No ejecutar después esas migraciones ni 005 ni 006 sobre la base creada aquí.
CREATE DATABASE IF NOT EXISTS del_sol_dev
  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE del_sol_dev;

DELIMITER $$
CREATE PROCEDURE inicializar_del_sol_dev()
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema=DATABASE()) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='La base contiene tablas. No se inicializó ni se borró nada.';
  END IF;
  CREATE TABLE Rol (
    Id INT NOT NULL AUTO_INCREMENT,
    `Descripción` CHAR(50) NOT NULL,
    PRIMARY KEY (Id)
  ) ENGINE=InnoDB;

  CREATE TABLE Empleado (
    Id INT NOT NULL AUTO_INCREMENT,
    Nombre CHAR(50) NOT NULL,
    Apellido CHAR(50) NOT NULL,
    Num_Documento INT(11) NULL,
    `Teléfono` CHAR(50) NULL,
    PRIMARY KEY (Id)
  ) ENGINE=InnoDB;

  CREATE TABLE Usuario (
    Id INT NOT NULL AUTO_INCREMENT,
    Nombre CHAR(50) NOT NULL,
    -- Ajuste técnico documentado: CHAR(50) no alcanza para un hash Argon2id.
    `Contraseña` VARCHAR(255) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    Id_empleado INT NULL,
    Id_Rol INT NULL,
    PRIMARY KEY (Id),
    UNIQUE KEY uq_usuario_nombre (Nombre),
    CONSTRAINT fk_usuario_empleado FOREIGN KEY (Id_empleado) REFERENCES Empleado (Id),
    CONSTRAINT fk_usuario_rol FOREIGN KEY (Id_Rol) REFERENCES Rol (Id)
  ) ENGINE=InnoDB;

  -- #==========# METADATOS TÉCNICOS FUERA DEL MODELO DE NEGOCIO #==========#
  CREATE TABLE usuario_seguridad (
    usuario_id INT NOT NULL,
    activo BOOLEAN NOT NULL DEFAULT TRUE,
    creado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    actualizado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (usuario_id),
    CONSTRAINT chk_usuario_seguridad_activo CHECK (activo IN (0,1)),
    CONSTRAINT fk_usuario_seguridad FOREIGN KEY (usuario_id) REFERENCES Usuario (Id)
  ) ENGINE=InnoDB;

  CREATE TABLE sesiones (
    token_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    usuario_id INT NOT NULL,
    csrf_token CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    creada_en_ms BIGINT UNSIGNED NOT NULL,
    actividad_en_ms BIGINT UNSIGNED NOT NULL,
    PRIMARY KEY (token_hash),
    KEY idx_sesiones_usuario (usuario_id),
    KEY idx_sesiones_creada (creada_en_ms),
    KEY idx_sesiones_actividad (actividad_en_ms),
    CONSTRAINT fk_sesiones_modelo_usuario FOREIGN KEY (usuario_id) REFERENCES Usuario (Id)
  ) ENGINE=InnoDB;


CREATE TABLE auditoria_eventos (
  id INT NOT NULL AUTO_INCREMENT,
  fecha_ms BIGINT UNSIGNED NOT NULL,
  actor_id INT NOT NULL,
  actor_nombre VARCHAR(50) NOT NULL,
  modulo VARCHAR(30) NOT NULL,
  accion VARCHAR(40) NOT NULL,
  registro_id INT NOT NULL,
  detalle JSON NOT NULL,
  PRIMARY KEY (id),
  KEY idx_auditoria_fecha (fecha_ms, id),
  KEY idx_auditoria_actor_fecha (actor_id, fecha_ms, id),
  KEY idx_auditoria_modulo_accion_fecha (modulo, accion, fecha_ms, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE Marca (
  Id INT NOT NULL AUTO_INCREMENT,
  `Descripción` CHAR(50) NULL,
  PRIMARY KEY (Id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE Produto (
  Id INT NOT NULL AUTO_INCREMENT,
  `Código` CHAR(20) NOT NULL,
  Nombre CHAR(100) NOT NULL,
  Id_Marca INT NOT NULL,
  Precio_Minorista DECIMAL(22,2) NULL,
  Precio_Mayorista DECIMAL(22,2) NULL,
  Precio_Compra DECIMAL(22,2) NULL,
  PRIMARY KEY (Id),
  UNIQUE KEY uq_produto_codigo (`Código`),
  KEY idx_produto_marca (Id_Marca),
  CONSTRAINT fk_produto_marca FOREIGN KEY (Id_Marca) REFERENCES Marca(Id),
  CONSTRAINT chk_produto_precios CHECK
    ((Precio_Minorista IS NULL OR Precio_Minorista>=0) AND
     (Precio_Mayorista IS NULL OR Precio_Mayorista>=0) AND
     (Precio_Compra IS NULL OR Precio_Compra>=0))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE Stock_Producto (
  Id INT NOT NULL AUTO_INCREMENT,
  Id_Producto INT NOT NULL,
  Stock INT NOT NULL,
  Stock_Minimo INT NOT NULL,
  Local INT(1) NULL,
  PRIMARY KEY (Id),
  UNIQUE KEY uq_stock_producto_local (Id_Producto, Local),
  CONSTRAINT fk_stock_produto FOREIGN KEY (Id_Producto) REFERENCES Produto(Id),
  CONSTRAINT chk_stock_no_negativo CHECK (Stock>=0 AND Stock_Minimo>=0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Estado separado: no se agrega una columna de negocio a Produto.
CREATE TABLE producto_estado (
  producto_id INT NOT NULL,
  activo BOOLEAN NOT NULL DEFAULT TRUE,
  PRIMARY KEY (producto_id),
  CONSTRAINT fk_producto_estado FOREIGN KEY (producto_id) REFERENCES Produto(Id),
  CONSTRAINT chk_producto_estado CHECK (activo IN (0,1))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


-- #==========# CLIENTES Y CUENTAS CORRIENTES - MODELO 2026 #==========#
-- Ajuste aprobado: Saldo y Monto usan DECIMAL(22,2).
-- Fecha, medio, referencia, motivo y claves de reintento se guardan en auditoría.
-- Cliente conserva Estado y solo Id_Zona; no se agrega Id_SubZona.

CREATE TABLE Zona (
  Id INT NOT NULL AUTO_INCREMENT,
  `Descripción` CHAR(50) NOT NULL,
  PRIMARY KEY (Id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE SubZona (
  Id INT NOT NULL AUTO_INCREMENT,
  Id_Zona INT NOT NULL,
  Descripcion CHAR(50) NOT NULL,
  PRIMARY KEY (Id),
  CONSTRAINT fk_subzona_zona FOREIGN KEY (Id_Zona) REFERENCES Zona(Id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE Cliente (
  id INT NOT NULL AUTO_INCREMENT,
  Nombre CHAR(50) NOT NULL,
  CUIT BIGINT(20) NULL,
  `Dirección` CHAR(50) NOT NULL,
  `Teléfono` CHAR(50) NOT NULL,
  Mail CHAR(50) NOT NULL,
  Estado INT(1) NULL DEFAULT 1,
  Id_Zona INT NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_cliente_cuit (CUIT),
  KEY idx_cliente_zona (Id_Zona),
  CONSTRAINT fk_cliente_zona FOREIGN KEY (Id_Zona) REFERENCES Zona(Id),
  CONSTRAINT chk_cliente_estado CHECK (Estado IS NULL OR Estado IN (0,1))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE Cuenta_Cte (
  Id INT NOT NULL AUTO_INCREMENT,
  ID_Cliente INT NOT NULL,
  Saldo DECIMAL(22,2) NOT NULL DEFAULT 0.00,
  PRIMARY KEY (Id),
  UNIQUE KEY uq_cuenta_cliente (ID_Cliente),
  UNIQUE KEY uq_cuenta_identidad_cliente (Id,ID_Cliente),
  CONSTRAINT fk_cuenta_cliente FOREIGN KEY (ID_Cliente) REFERENCES Cliente(id),
  CONSTRAINT chk_cuenta_deuda_no_negativa CHECK (Saldo>=0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE Pago_Cte (
  Id INT NOT NULL AUTO_INCREMENT,
  ID_Cliente INT NOT NULL,
  ID_Cuenta_Cte INT NOT NULL,
  Monto DECIMAL(22,2) NULL,
  Id_Usuario INT NULL,
  PRIMARY KEY (Id),
  CONSTRAINT fk_pago_cliente FOREIGN KEY (ID_Cliente) REFERENCES Cliente(id),
  CONSTRAINT fk_pago_cuenta_cliente FOREIGN KEY (ID_Cuenta_Cte,ID_Cliente) REFERENCES Cuenta_Cte(Id,ID_Cliente),
  CONSTRAINT fk_pago_usuario FOREIGN KEY (Id_Usuario) REFERENCES Usuario(Id),
  CONSTRAINT chk_pago_monto CHECK (Monto IS NULL OR Monto>0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- #==========# REMITOS MAYORISTAS DEL MODELO ORIGINAL 2026 #==========#
-- Importes exactos con el criterio DECIMAL usado en precios y cuentas.

CREATE TABLE Remito (
  Id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  Numero BIGINT(20) NULL,
  Id_Cliente INT NOT NULL,
  Monto_Total DECIMAL(22,2) NULL,
  Descuento_Total DECIMAL(22,2) NULL,
  Fecha DATE NULL,
  `Observación` CHAR(75) NULL,
  Id_Usuario INT NULL,
  UNIQUE KEY uq_remito_numero (Numero),
  CONSTRAINT fk_remito_cliente FOREIGN KEY (Id_Cliente) REFERENCES Cliente(id),
  CONSTRAINT fk_remito_usuario FOREIGN KEY (Id_Usuario) REFERENCES Usuario(Id),
  CONSTRAINT chk_remito_total CHECK (Monto_Total>0 AND Descuento_Total>=0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE Detalle_Remito (
  Id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  Id_Remito INT NOT NULL,
  Id_Producto INT NOT NULL,
  Cantidad INT NULL,
  Descuento DECIMAL(4,2) NULL,
  Total_Descuento DECIMAL(22,2) NULL,
  UNIQUE KEY uq_detalle_remito_producto (Id_Remito,Id_Producto),
  CONSTRAINT fk_detalle_remito FOREIGN KEY (Id_Remito) REFERENCES Remito(Id),
  CONSTRAINT fk_detalle_producto FOREIGN KEY (Id_Producto) REFERENCES Produto(Id),
  CONSTRAINT chk_detalle_cantidad CHECK (Cantidad>0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
-- Datos técnicos ausentes del modelo: local, instante, reintento y precios históricos.
CREATE TABLE remito_operacion (
  remito_id INT NOT NULL PRIMARY KEY,
  local INT NOT NULL,
  fecha_ms BIGINT NOT NULL,
  actor_id INT NOT NULL,
  request_id CHAR(36) NOT NULL,
  solicitud JSON NOT NULL,
  resultado JSON NOT NULL,
  UNIQUE KEY uq_remito_actor_request (actor_id,request_id),
  CONSTRAINT fk_operacion_remito FOREIGN KEY (remito_id) REFERENCES Remito(Id),
  CONSTRAINT fk_operacion_actor FOREIGN KEY (actor_id) REFERENCES Usuario(Id),
  CONSTRAINT chk_remito_local CHECK (local>0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- #==========# CORRECCIONES SIN BORRAR EL HISTORIAL ORIGINAL #==========#

CREATE TABLE movimiento_correccion (
  evento_id INT NOT NULL PRIMARY KEY,
  cuenta_id INT NOT NULL,
  pago_id INT NULL,
  remito_id INT NULL,
  version INT NOT NULL,
  anulado BOOLEAN NOT NULL DEFAULT FALSE,
  monto DECIMAL(22,2) NOT NULL,
  datos JSON NOT NULL,
  editor_id INT NOT NULL,
  fecha_ms BIGINT NOT NULL,
  UNIQUE KEY uq_correccion_pago (pago_id),
  UNIQUE KEY uq_correccion_remito (remito_id),
  CONSTRAINT fk_correccion_cuenta FOREIGN KEY (cuenta_id) REFERENCES Cuenta_Cte(Id),
  CONSTRAINT fk_correccion_pago FOREIGN KEY (pago_id) REFERENCES Pago_Cte(Id),
  CONSTRAINT fk_correccion_remito FOREIGN KEY (remito_id) REFERENCES Remito(Id),
  CONSTRAINT fk_correccion_editor FOREIGN KEY (editor_id) REFERENCES Usuario(Id),
  CONSTRAINT chk_correccion_monto CHECK (monto>=0 AND version>0),
  CONSTRAINT chk_correccion_anulado CHECK (anulado IN (0,1))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- #==========# AMPLIACIÓN DE VENTAS APROBADA: OCHO TABLAS #==========#

CREATE TABLE Venta_Minorista (
 Id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
 Id_Cliente INT NULL, Id_Usuario INT NOT NULL, Local INT NOT NULL,
 Fecha DATETIME(3) NOT NULL, Monto_Total DECIMAL(22,2) NOT NULL,
 Descuento_Total DECIMAL(22,2) NOT NULL, Observacion VARCHAR(200) NOT NULL DEFAULT '',
 Request_Id CHAR(36) NOT NULL, Solicitud JSON NOT NULL,
 UNIQUE KEY uq_minorista_request (Id_Usuario,Request_Id),
 FOREIGN KEY (Id_Cliente) REFERENCES Cliente(id), FOREIGN KEY (Id_Usuario) REFERENCES Usuario(Id),
 CHECK (Monto_Total>0 AND Descuento_Total>=0 AND Local>0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE Detalle_Venta_Minorista (
 Id INT NOT NULL AUTO_INCREMENT PRIMARY KEY, Id_Venta_Minorista INT NOT NULL,
 Id_Producto INT NOT NULL, Cantidad INT NOT NULL, Precio_Unitario DECIMAL(22,2) NOT NULL,
 Descuento DECIMAL(4,2) NOT NULL, Total_Descuento DECIMAL(22,2) NOT NULL,
 Subtotal DECIMAL(22,2) NOT NULL, Producto_Nombre VARCHAR(100) NOT NULL, Producto_Codigo VARCHAR(20) NOT NULL,
 UNIQUE KEY uq_minorista_producto (Id_Venta_Minorista,Id_Producto),
 FOREIGN KEY (Id_Venta_Minorista) REFERENCES Venta_Minorista(Id), FOREIGN KEY (Id_Producto) REFERENCES Produto(Id),
 CHECK (Cantidad>0 AND Precio_Unitario>0 AND Descuento>=0 AND Total_Descuento>=0 AND Subtotal>0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE Cobro_Minorista (
 Id INT NOT NULL AUTO_INCREMENT PRIMARY KEY, Id_Venta_Minorista INT NOT NULL,
 Id_Usuario INT NOT NULL, Fecha DATETIME(3) NOT NULL, Monto DECIMAL(22,2) NOT NULL,
 Medio_Pago VARCHAR(20) NOT NULL, Referencia VARCHAR(50) NOT NULL DEFAULT '',
 FOREIGN KEY (Id_Venta_Minorista) REFERENCES Venta_Minorista(Id), FOREIGN KEY (Id_Usuario) REFERENCES Usuario(Id),
 CHECK (Monto>0), CHECK (Medio_Pago IN ('efectivo','transferencia','tarjeta','cheque','otro'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE Caja_Turno (
 Id INT NOT NULL AUTO_INCREMENT PRIMARY KEY, Local INT NOT NULL, Id_Usuario INT NOT NULL,
 Fecha_Apertura DATETIME(3) NOT NULL, Fecha_Cierre DATETIME(3) NULL,
 Request_Id CHAR(36) NOT NULL, UNIQUE KEY uq_turno_request (Id_Usuario,Request_Id),
 Fondo_Inicial DECIMAL(22,2) NOT NULL, Efectivo_Declarado DECIMAL(22,2) NULL,
 Diferencia DECIMAL(22,2) NULL, Observacion VARCHAR(200) NOT NULL DEFAULT '', Resumen_Cierre JSON NULL,
 Abierta TINYINT GENERATED ALWAYS AS (IF(Fecha_Cierre IS NULL,1,NULL)) STORED,
 UNIQUE KEY uq_caja_abierta (Local,Id_Usuario,Abierta), FOREIGN KEY (Id_Usuario) REFERENCES Usuario(Id),
 CHECK (Local>0 AND Fondo_Inicial>=0 AND (Efectivo_Declarado IS NULL OR Efectivo_Declarado>=0))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE Nota_Credito (
 Id INT NOT NULL AUTO_INCREMENT PRIMARY KEY, Id_Remito INT NULL, Id_Venta_Minorista INT NULL,
 Id_Usuario INT NOT NULL, Local INT NOT NULL, Fecha DATETIME(3) NOT NULL,
 Motivo VARCHAR(200) NOT NULL, Monto_Total DECIMAL(22,2) NOT NULL, Monto_Aplicado_Cuenta DECIMAL(22,2) NOT NULL,
 Request_Id CHAR(36) NOT NULL, Solicitud JSON NOT NULL,
 UNIQUE KEY uq_nota_request (Id_Usuario,Request_Id),
 FOREIGN KEY (Id_Remito) REFERENCES Remito(Id), FOREIGN KEY (Id_Venta_Minorista) REFERENCES Venta_Minorista(Id),
 FOREIGN KEY (Id_Usuario) REFERENCES Usuario(Id),
 CHECK ((Id_Remito IS NOT NULL)+(Id_Venta_Minorista IS NOT NULL)=1),
 CHECK (Monto_Total>0 AND Monto_Aplicado_Cuenta>=0 AND Monto_Aplicado_Cuenta<=Monto_Total)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE Detalle_Nota_Credito (
 Id INT NOT NULL AUTO_INCREMENT PRIMARY KEY, Id_Nota_Credito INT NOT NULL,
 Id_Detalle_Remito INT NULL, Id_Detalle_Venta_Minorista INT NULL,
 Cantidad INT NOT NULL, Precio_Unitario DECIMAL(22,2) NOT NULL, Importe DECIMAL(22,2) NOT NULL,
 Reingresa_Stock BOOLEAN NOT NULL,
 FOREIGN KEY (Id_Nota_Credito) REFERENCES Nota_Credito(Id), FOREIGN KEY (Id_Detalle_Remito) REFERENCES Detalle_Remito(Id),
 FOREIGN KEY (Id_Detalle_Venta_Minorista) REFERENCES Detalle_Venta_Minorista(Id),
 CHECK ((Id_Detalle_Remito IS NOT NULL)+(Id_Detalle_Venta_Minorista IS NOT NULL)=1), CHECK (Cantidad>0 AND Importe>=0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE Reintegro_Cliente (
 Id INT NOT NULL AUTO_INCREMENT PRIMARY KEY, Id_Nota_Credito INT NOT NULL, Id_Usuario INT NOT NULL,
 Fecha DATETIME(3) NOT NULL, Monto DECIMAL(22,2) NOT NULL, Medio_Pago VARCHAR(20) NOT NULL,
 Referencia VARCHAR(50) NOT NULL DEFAULT '',
 FOREIGN KEY (Id_Nota_Credito) REFERENCES Nota_Credito(Id), FOREIGN KEY (Id_Usuario) REFERENCES Usuario(Id),
 CHECK (Monto>0), CHECK (Medio_Pago IN ('efectivo','transferencia','tarjeta','cheque','otro'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE Movimiento_Caja (
 Id INT NOT NULL AUTO_INCREMENT PRIMARY KEY, Id_Caja_Turno INT NOT NULL, Id_Usuario INT NOT NULL,
 Fecha DATETIME(3) NOT NULL, Tipo VARCHAR(10) NOT NULL, Medio_Pago VARCHAR(20) NOT NULL,
 Monto DECIMAL(22,2) NOT NULL, Id_Cobro_Minorista INT NULL, Id_Pago_Cte INT NULL, Id_Reintegro INT NULL,
 Clave_Operacion VARCHAR(100) NOT NULL, Motivo VARCHAR(250) NOT NULL,
 UNIQUE KEY uq_caja_operacion (Clave_Operacion),
 FOREIGN KEY (Id_Caja_Turno) REFERENCES Caja_Turno(Id), FOREIGN KEY (Id_Usuario) REFERENCES Usuario(Id),
 FOREIGN KEY (Id_Cobro_Minorista) REFERENCES Cobro_Minorista(Id), FOREIGN KEY (Id_Pago_Cte) REFERENCES Pago_Cte(Id),
 FOREIGN KEY (Id_Reintegro) REFERENCES Reintegro_Cliente(Id),
 CHECK ((Id_Cobro_Minorista IS NOT NULL)+(Id_Pago_Cte IS NOT NULL)+(Id_Reintegro IS NOT NULL)=1),
 CHECK (Monto>0 AND Tipo IN ('ingreso','egreso')),
 CHECK (Medio_Pago IN ('efectivo','transferencia','tarjeta','cheque','otro'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

  -- #==========# CATÁLOGO DE ROLES SIN CUENTAS DE USUARIO #==========#

CREATE TABLE configuracion_stock (
  id TINYINT UNSIGNED NOT NULL PRIMARY KEY,
  activo BOOLEAN NOT NULL DEFAULT TRUE,
  version INT UNSIGNED NOT NULL DEFAULT 0,
  CONSTRAINT chk_config_stock_id CHECK (id=1),
  CONSTRAINT chk_config_stock_activo CHECK (activo IN (0,1))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
INSERT INTO configuracion_stock(id,activo,version) VALUES (1,1,0);
-- Referencias técnicas con limpieza en cascada, sin modificar tablas originales.
CREATE TABLE operacion_stock (
  remito_id INT NULL,
  minorista_id INT NULL,
  controla BOOLEAN NOT NULL,
  UNIQUE KEY uq_stock_remito (remito_id),
  UNIQUE KEY uq_stock_minorista (minorista_id),
  CONSTRAINT fk_stock_remito FOREIGN KEY (remito_id) REFERENCES Remito(Id) ON DELETE CASCADE,
  CONSTRAINT fk_stock_minorista FOREIGN KEY (minorista_id) REFERENCES Venta_Minorista(Id) ON DELETE CASCADE,
  CONSTRAINT chk_stock_origen CHECK ((remito_id IS NULL) <> (minorista_id IS NULL)),
  CONSTRAINT chk_operacion_stock_controla CHECK (controla IN (0,1))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE Proveedor (
 Id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
 Razon_Social CHAR(50) NOT NULL,
 CUIT BIGINT NULL,
 `Dirección` CHAR(50) NOT NULL,
 `Teléfono` CHAR(50) NULL,
 Mail CHAR(50) NULL,
 Contacto CHAR(50) NULL,
 UNIQUE KEY uq_proveedor_cuit(CUIT)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE Cuenta_Con_Proveedor (
 Id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
 Id_Proveedor INT NOT NULL,
 Monto_total DECIMAL(22,2) NULL,
 UNIQUE KEY uq_cuenta_proveedor(Id_Proveedor),
 CONSTRAINT fk_cuenta_proveedor FOREIGN KEY(Id_Proveedor) REFERENCES Proveedor(Id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE Factura (
 Id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
 Numero CHAR(13) NOT NULL,
 Monto DECIMAL(22,2) NOT NULL,
 Id_Proveedor INT NOT NULL,
 `Fecha_emisión` DATE NOT NULL,
 Fecha_Vencimiento DATE NOT NULL,
 UNIQUE KEY uq_factura_proveedor(Id_Proveedor,Numero),
 CONSTRAINT fk_factura_proveedor FOREIGN KEY(Id_Proveedor) REFERENCES Proveedor(Id),
 CONSTRAINT chk_factura_importe CHECK(Monto>0),
 CONSTRAINT chk_factura_fechas CHECK(Fecha_Vencimiento>=`Fecha_emisión`),
 KEY ix_factura_fifo(Id_Proveedor,`Fecha_emisión`,Id),
 KEY ix_factura_vencimiento(Id_Proveedor,Fecha_Vencimiento)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE Pago_a_Proveedor (
 Id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
 Id_Proveedor INT NOT NULL,
 Nro_Recibo INT NOT NULL,
 Monto DECIMAL(22,2) NOT NULL,
 Fecha DATE NULL,
 Tipo_Pago INT NULL,
 Id_Usuario INT NOT NULL,
 UNIQUE KEY uq_recibo_proveedor(Id_Proveedor,Nro_Recibo),
 CONSTRAINT fk_pago_proveedor FOREIGN KEY(Id_Proveedor) REFERENCES Proveedor(Id),
 CONSTRAINT fk_pago_proveedor_usuario FOREIGN KEY(Id_Usuario) REFERENCES Usuario(Id),
 CONSTRAINT chk_pago_proveedor_importe CHECK(Monto>0),
 CONSTRAINT chk_pago_proveedor_tipo CHECK(Tipo_Pago IS NULL OR Tipo_Pago BETWEEN 1 AND 5)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
-- Baja lógica técnica; no agrega columnas al Proveedor original.
CREATE TABLE proveedor_estado (
 proveedor_id INT NOT NULL PRIMARY KEY,
 activo BOOLEAN NOT NULL DEFAULT TRUE,
 CONSTRAINT fk_proveedor_estado FOREIGN KEY(proveedor_id) REFERENCES Proveedor(Id),
 CONSTRAINT chk_proveedor_activo CHECK(activo IN(0,1))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE Nota_Credito_Proveedor (
 Id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
 Id_Proveedor INT NOT NULL,
 Numero CHAR(13) NOT NULL,
 Fecha DATE NOT NULL,
 Id_Factura_Origen INT NULL,
 Monto DECIMAL(22,2) NOT NULL,
 Motivo VARCHAR(250) NOT NULL,
 Id_Usuario INT NOT NULL,
 Request_Id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 Creada_En DATETIME(3) NOT NULL,
 UNIQUE KEY uq_nota_proveedor(Id_Proveedor,Numero),
 UNIQUE KEY uq_nota_proveedor_request(Id_Usuario,Request_Id),
 CONSTRAINT fk_nota_proveedor FOREIGN KEY(Id_Proveedor) REFERENCES Proveedor(Id),
 CONSTRAINT fk_nota_factura_origen FOREIGN KEY(Id_Factura_Origen) REFERENCES Factura(Id),
 CONSTRAINT fk_nota_proveedor_usuario FOREIGN KEY(Id_Usuario) REFERENCES Usuario(Id),
 CONSTRAINT chk_nota_proveedor_importe CHECK(Monto>0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE Aplicacion_Cuenta_Proveedor (
 Id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
 Id_Factura INT NOT NULL,
 Id_Pago_Proveedor INT NULL,
 Id_Nota_Credito_Proveedor INT NULL,
 Monto DECIMAL(22,2) NOT NULL,
 CONSTRAINT fk_aplicacion_factura FOREIGN KEY(Id_Factura) REFERENCES Factura(Id),
 CONSTRAINT fk_aplicacion_pago FOREIGN KEY(Id_Pago_Proveedor) REFERENCES Pago_a_Proveedor(Id),
 CONSTRAINT fk_aplicacion_nota FOREIGN KEY(Id_Nota_Credito_Proveedor) REFERENCES Nota_Credito_Proveedor(Id),
 UNIQUE KEY uq_aplicacion_pago(Id_Factura,Id_Pago_Proveedor),
 UNIQUE KEY uq_aplicacion_nota(Id_Factura,Id_Nota_Credito_Proveedor),
 CONSTRAINT chk_aplicacion_origen CHECK((Id_Pago_Proveedor IS NULL)<>(Id_Nota_Credito_Proveedor IS NULL)),
 CONSTRAINT chk_aplicacion_importe CHECK(Monto>0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE Orden_Compra (
 Id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
 Numero INT NOT NULL,
 Fecha_Pedido DATE NULL,
 Id_Proveedor INT NOT NULL,
 UNIQUE KEY uq_orden_numero(Numero),
 CONSTRAINT fk_orden_proveedor FOREIGN KEY(Id_Proveedor) REFERENCES Proveedor(Id),
 CONSTRAINT chk_orden_numero CHECK(Numero>0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE Orden_Compra_Detalle (
 Id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
 Id_Producto INT NOT NULL,
 Id_Orden_Compra INT NOT NULL,
 Cantidad INT NOT NULL,
 UNIQUE KEY uq_orden_producto(Id_Orden_Compra,Id_Producto),
 UNIQUE KEY uq_detalle_orden(Id,Id_Orden_Compra),
 CONSTRAINT fk_orden_detalle_producto FOREIGN KEY(Id_Producto) REFERENCES Produto(Id),
 CONSTRAINT fk_orden_detalle_orden FOREIGN KEY(Id_Orden_Compra) REFERENCES Orden_Compra(Id),
 CONSTRAINT chk_orden_cantidad CHECK(Cantidad>0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
-- Estado, versión y origen técnico separados de las columnas originales.
CREATE TABLE orden_compra_estado (
 orden_id INT NOT NULL PRIMARY KEY,
 anulada BOOLEAN NOT NULL DEFAULT FALSE,
 motivo VARCHAR(250) NULL,
 usuario_anulacion INT NULL,
 fecha_anulacion DATETIME(3) NULL,
 version INT NOT NULL DEFAULT 0,
 CONSTRAINT fk_orden_estado FOREIGN KEY(orden_id) REFERENCES Orden_Compra(Id),
 CONSTRAINT fk_orden_anulador FOREIGN KEY(usuario_anulacion) REFERENCES Usuario(Id),
 CONSTRAINT chk_orden_anulada CHECK(anulada IN(0,1))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE Recepcion_Compra (
 Id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
 Id_Orden_Compra INT NOT NULL,
 Local INT NOT NULL,
 Fecha DATE NOT NULL,
 Comprobante VARCHAR(50) NOT NULL,
 Observacion VARCHAR(250) NOT NULL,
 Id_Factura INT NULL,
 Id_Usuario INT NOT NULL,
 Controla_Stock BOOLEAN NOT NULL,
 Creada_En DATETIME(3) NOT NULL,
 UNIQUE KEY uq_recepcion_comprobante(Id_Orden_Compra,Comprobante),
 UNIQUE KEY uq_recepcion_orden(Id,Id_Orden_Compra),
 CONSTRAINT fk_recepcion_orden FOREIGN KEY(Id_Orden_Compra) REFERENCES Orden_Compra(Id),
 CONSTRAINT fk_recepcion_factura FOREIGN KEY(Id_Factura) REFERENCES Factura(Id),
 CONSTRAINT fk_recepcion_usuario FOREIGN KEY(Id_Usuario) REFERENCES Usuario(Id),
 CONSTRAINT chk_recepcion_local CHECK(Local>0),
 CONSTRAINT chk_recepcion_stock CHECK(Controla_Stock IN(0,1))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE Recepcion_Compra_Detalle (
 Id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
 Id_Recepcion INT NOT NULL,
 Id_Orden_Compra INT NOT NULL,
 Id_Orden_Detalle INT NOT NULL,
 Cantidad INT NOT NULL,
 UNIQUE KEY uq_recepcion_linea(Id_Recepcion,Id_Orden_Detalle),
 CONSTRAINT fk_rec_det_recepcion FOREIGN KEY(Id_Recepcion,Id_Orden_Compra) REFERENCES Recepcion_Compra(Id,Id_Orden_Compra),
 CONSTRAINT fk_rec_det_orden FOREIGN KEY(Id_Orden_Detalle,Id_Orden_Compra) REFERENCES Orden_Compra_Detalle(Id,Id_Orden_Compra),
 CONSTRAINT chk_recepcion_cantidad CHECK(Cantidad>0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE Presupuesto (
 Id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
 Numero VARCHAR(36) NOT NULL,
 Fecha DATE NOT NULL,
 Modalidad VARCHAR(10) NOT NULL,
 Id_Cliente INT NULL,
 Destinatario VARCHAR(50) NOT NULL,
 CUIT VARCHAR(19) NULL,
 Direccion VARCHAR(50) NOT NULL,
 Local INT NOT NULL,
 Id_Usuario INT NOT NULL,
 Vigencia_Hasta DATE NULL,
 Observacion VARCHAR(250) NOT NULL,
 Monto_Total DECIMAL(22,2) NOT NULL,
 Descuento_Total DECIMAL(22,2) NOT NULL,
 Creado_En DATETIME(3) NOT NULL,
 Actualizado_En DATETIME(3) NOT NULL,
 UNIQUE KEY uq_presupuesto_numero(Numero),
 CONSTRAINT fk_presupuesto_cliente FOREIGN KEY(Id_Cliente) REFERENCES Cliente(id),
 CONSTRAINT fk_presupuesto_usuario FOREIGN KEY(Id_Usuario) REFERENCES Usuario(Id),
 CONSTRAINT chk_presupuesto_modalidad CHECK(Modalidad IN('retail','wholesale')),
 CONSTRAINT chk_presupuesto_destino CHECK(Modalidad='retail' OR Id_Cliente IS NOT NULL),
 CONSTRAINT chk_presupuesto_total CHECK(Monto_Total>0 AND Descuento_Total>=0),
 CONSTRAINT chk_presupuesto_vigencia CHECK(Vigencia_Hasta IS NULL OR Vigencia_Hasta>=Fecha),
 CONSTRAINT chk_presupuesto_local CHECK(Local>0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE Presupuesto_Detalle (
 Id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
 Id_Presupuesto INT NOT NULL,
 Id_Producto INT NOT NULL,
 Codigo VARCHAR(20) NOT NULL,
 Descripcion VARCHAR(100) NOT NULL,
 Cantidad INT NOT NULL,
 Precio_Unitario DECIMAL(22,2) NOT NULL,
 Descuento DECIMAL(5,2) NOT NULL,
 Importe_Descuento DECIMAL(22,2) NOT NULL,
 Importe DECIMAL(22,2) NOT NULL,
 UNIQUE KEY uq_presupuesto_producto(Id_Presupuesto,Id_Producto),
 CONSTRAINT fk_presupuesto_detalle FOREIGN KEY(Id_Presupuesto) REFERENCES Presupuesto(Id),
 CONSTRAINT fk_presupuesto_producto FOREIGN KEY(Id_Producto) REFERENCES Produto(Id),
 CONSTRAINT chk_presupuesto_cantidad CHECK(Cantidad>0),
 CONSTRAINT chk_presupuesto_precio CHECK(Precio_Unitario>0 AND Importe>0 AND Importe_Descuento>=0),
 CONSTRAINT chk_presupuesto_descuento CHECK(Descuento BETWEEN 0 AND 99.99)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE presupuesto_estado (
 presupuesto_id INT NOT NULL PRIMARY KEY,
 anulado BOOLEAN NOT NULL DEFAULT FALSE,
 motivo VARCHAR(250) NULL,
 usuario_anulacion INT NULL,
 fecha_anulacion DATETIME(3) NULL,
 version INT NOT NULL DEFAULT 0,
 CONSTRAINT fk_presupuesto_estado FOREIGN KEY(presupuesto_id) REFERENCES Presupuesto(Id),
 CONSTRAINT fk_presupuesto_anulador FOREIGN KEY(usuario_anulacion) REFERENCES Usuario(Id),
 CONSTRAINT chk_presupuesto_anulado CHECK(anulado IN(0,1))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- #==========# HISTORIAL INMUTABLE DE CORRECCIONES MINORISTAS #==========#
-- Ejecutar con una cuenta administradora sobre la base activa del sistema.
CREATE TABLE venta_minorista_correccion (
 id INT NOT NULL AUTO_INCREMENT,
 venta_id INT NOT NULL,
 version INT NOT NULL,
 estado VARCHAR(10) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 motivo VARCHAR(200) NOT NULL,
 datos_antes JSON NOT NULL,
 datos_despues JSON NOT NULL,
 solicitud JSON NOT NULL,
 efectos JSON NOT NULL,
 editor_id INT NOT NULL,
 fecha_ms BIGINT UNSIGNED NOT NULL,
 request_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 PRIMARY KEY(id),
 UNIQUE KEY uq_correccion_venta_version(venta_id,version),
 UNIQUE KEY uq_correccion_editor_request(editor_id,request_id),
 CONSTRAINT fk_correccion_minorista_venta FOREIGN KEY(venta_id) REFERENCES Venta_Minorista(Id),
 CONSTRAINT fk_correccion_minorista_editor FOREIGN KEY(editor_id) REFERENCES Usuario(Id),
 CONSTRAINT chk_correccion_minorista_version CHECK(version>0),
 CONSTRAINT chk_correccion_minorista_estado CHECK(estado IN('corregida','anulada')),
 CONSTRAINT chk_correccion_minorista_motivo CHECK(CHAR_LENGTH(TRIM(motivo))>0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


  INSERT INTO Rol (`Descripción`) VALUES
    ('Administrador del sistema'),
    ('Administrativo general'),
    ('Administrativo de ventas');
END$$
DELIMITER ;
CALL inicializar_del_sol_dev();
DROP PROCEDURE inicializar_del_sol_dev;

-- Deben aparecer cuarenta y cinco tablas y tres roles; no se crean empleados ni usuarios.
SHOW TABLES;
SELECT Id, `Descripción` FROM Rol;
