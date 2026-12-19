-- #==========# REMITOS MAYORISTAS DEL MODELO ORIGINAL 2026 #==========#
-- Importes exactos con el criterio DECIMAL usado en precios y cuentas.
USE del_sol_dev;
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
