-- #==========# CORRECCIONES SIN BORRAR EL HISTORIAL ORIGINAL #==========#
USE del_sol_dev;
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
