-- #==========# ORDEN ORIGINAL Y RECEPCIONES PARCIALES APROBADAS #==========#
USE del_sol_dev;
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
