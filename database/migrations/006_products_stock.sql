-- #==========# PRODUCTOS Y STOCK DEL MODELO ORIGINAL 2026 #==========#
-- Ejecutar una vez con cuenta administradora en la base vigente.
-- Se conserva el nombre original Produto. Ajustes aprobados:
-- precios DECIMAL(22,2) y tabla técnica producto_estado para la baja lógica.
USE del_sol_dev;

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
