-- #==========# AMPLIACIÓN DE VENTAS APROBADA: OCHO TABLAS #==========#
USE del_sol_dev;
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
