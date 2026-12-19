-- #==========# CLIENTES Y CUENTAS CORRIENTES - MODELO 2026 #==========#
-- Ajuste aprobado: Saldo y Monto usan DECIMAL(22,2).
-- Fecha, medio, referencia, motivo y claves de reintento se guardan en auditoría.
-- Cliente conserva Estado y solo Id_Zona; no se agrega Id_SubZona.
USE del_sol_dev;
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
