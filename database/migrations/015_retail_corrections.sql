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
