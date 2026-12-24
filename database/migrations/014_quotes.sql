-- #==========# PRESUPUESTOS: AMPLIACIÓN APROBADA DEL MODELO 2026 #==========#
-- El informe exige presupuestos sin afectar stock, caja, ventas ni deuda.
USE del_sol_dev;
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
