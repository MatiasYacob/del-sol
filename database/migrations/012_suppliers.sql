-- #==========# PROVEEDORES DEL MODELO 2026 Y AMPLIACIONES APROBADAS #==========#
USE del_sol_dev;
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
