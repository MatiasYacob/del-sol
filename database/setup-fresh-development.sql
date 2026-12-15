-- #==========# INSTALACIÓN LIMPIA DE DESARROLLO #==========#
-- Abrir en Workbench con una cuenta administradora del servidor de pruebas.
-- Solo sirve para una base sin tablas; no borra ni reemplaza datos existentes.
-- Este archivo sustituye la secuencia histórica 001 a 004 en instalaciones nuevas.
-- No ejecutar después esas migraciones sobre la base creada aquí.
CREATE DATABASE IF NOT EXISTS del_sol_dev
  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE del_sol_dev;

DELIMITER $$
CREATE PROCEDURE inicializar_del_sol_dev()
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema=DATABASE()) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='La base contiene tablas. No se inicializó ni se borró nada.';
  END IF;
  CREATE TABLE Rol (
    Id INT NOT NULL AUTO_INCREMENT,
    `Descripción` CHAR(50) NOT NULL,
    PRIMARY KEY (Id)
  ) ENGINE=InnoDB;

  CREATE TABLE Empleado (
    Id INT NOT NULL AUTO_INCREMENT,
    Nombre CHAR(50) NOT NULL,
    Apellido CHAR(50) NOT NULL,
    Num_Documento INT(11) NULL,
    `Teléfono` CHAR(50) NULL,
    PRIMARY KEY (Id)
  ) ENGINE=InnoDB;

  CREATE TABLE Usuario (
    Id INT NOT NULL AUTO_INCREMENT,
    Nombre CHAR(50) NOT NULL,
    -- Ajuste técnico documentado: CHAR(50) no alcanza para un hash Argon2id.
    `Contraseña` VARCHAR(255) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    Id_empleado INT NULL,
    Id_Rol INT NULL,
    PRIMARY KEY (Id),
    UNIQUE KEY uq_usuario_nombre (Nombre),
    CONSTRAINT fk_usuario_empleado FOREIGN KEY (Id_empleado) REFERENCES Empleado (Id),
    CONSTRAINT fk_usuario_rol FOREIGN KEY (Id_Rol) REFERENCES Rol (Id)
  ) ENGINE=InnoDB;

  -- #==========# METADATOS TÉCNICOS FUERA DEL MODELO DE NEGOCIO #==========#
  CREATE TABLE usuario_seguridad (
    usuario_id INT NOT NULL,
    activo BOOLEAN NOT NULL DEFAULT TRUE,
    creado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    actualizado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (usuario_id),
    CONSTRAINT chk_usuario_seguridad_activo CHECK (activo IN (0,1)),
    CONSTRAINT fk_usuario_seguridad FOREIGN KEY (usuario_id) REFERENCES Usuario (Id)
  ) ENGINE=InnoDB;

  CREATE TABLE sesiones (
    token_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    usuario_id INT NOT NULL,
    csrf_token CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    creada_en_ms BIGINT UNSIGNED NOT NULL,
    actividad_en_ms BIGINT UNSIGNED NOT NULL,
    PRIMARY KEY (token_hash),
    KEY idx_sesiones_usuario (usuario_id),
    KEY idx_sesiones_creada (creada_en_ms),
    KEY idx_sesiones_actividad (actividad_en_ms),
    CONSTRAINT fk_sesiones_modelo_usuario FOREIGN KEY (usuario_id) REFERENCES Usuario (Id)
  ) ENGINE=InnoDB;

  -- #==========# CATÁLOGO DE ROLES SIN CUENTAS DE USUARIO #==========#
  INSERT INTO Rol (`Descripción`) VALUES
    ('Administrador del sistema'),
    ('Administrativo general'),
    ('Administrativo de ventas');
END$$
DELIMITER ;
CALL inicializar_del_sol_dev();
DROP PROCEDURE inicializar_del_sol_dev;

-- Deben aparecer cinco tablas y tres roles; no se crean empleados ni usuarios.
SHOW TABLES;
SELECT Id, `Descripción` FROM Rol;
