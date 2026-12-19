-- #==========# CONFIGURACIÓN TÉCNICA; NO MODIFICA ENTIDADES ORIGINALES #==========#
USE del_sol_dev;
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
