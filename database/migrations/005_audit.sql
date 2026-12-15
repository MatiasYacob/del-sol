-- #==========# AUDITORÍA TÉCNICA DEL SISTEMA #==========#
-- Ejecutar una vez en la base vigente, después del esquema de identidad.
-- No altera Usuario, Empleado ni Rol. No registra operaciones anteriores.
USE del_sol_dev;
CREATE TABLE auditoria_eventos (
  id INT NOT NULL AUTO_INCREMENT,
  fecha_ms BIGINT UNSIGNED NOT NULL,
  actor_id INT NOT NULL,
  actor_nombre VARCHAR(50) NOT NULL,
  modulo VARCHAR(30) NOT NULL,
  accion VARCHAR(40) NOT NULL,
  registro_id INT NOT NULL,
  detalle JSON NOT NULL,
  PRIMARY KEY (id),
  KEY idx_auditoria_fecha (fecha_ms, id),
  KEY idx_auditoria_actor_fecha (actor_id, fecha_ms, id),
  KEY idx_auditoria_modulo_accion_fecha (modulo, accion, fecha_ms, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
-- Sin FK al actor o al registro: el historial conserva identidad y descripción
-- aunque en el futuro se elimine una cuenta. No exponer borrado desde la API.
