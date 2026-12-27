import { applicationDatabase } from "./application-database.mjs";
import { mysqlSecurity } from "./mysql-security.mjs";
// #==========# ASISTENTE LOCAL DE RESTABLECIMIENTO #==========#
// Requiere acceso local al .env. No publica un endpoint de recuperación.
import { loadEnvFile } from "node:process";
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { fileURLToPath } from "node:url";
import mysql from "mysql2/promise";
import { resetUserPassword } from "./reset-password-core.mjs";

let hidden = false;
const output = new Writable({
  write(chunk, encoding, callback) {
    if (!hidden) process.stdout.write(chunk, encoding);
    callback();
  },
});
const input = createInterface({ input: process.stdin, output, terminal: true });
let connection;

try {
  loadEnvFile(fileURLToPath(new URL("../.env", import.meta.url)));
  const username = (
    await input.question("Usuario cuya contraseña querés restablecer: ")
  ).trim();
  process.stdout.write(
    "Nueva contraseña (mínimo 12 caracteres, no se muestra): ",
  );
  hidden = true;
  const password = await input.question("");
  hidden = false;
  process.stdout.write("\nRepetir la nueva contraseña: ");
  hidden = true;
  const confirmation = await input.question("");
  hidden = false;
  process.stdout.write("\n");

  connection = await mysql.createConnection({
    ...mysqlSecurity(),
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: applicationDatabase(),
    connectTimeout: 5000,
  });
  await resetUserPassword(connection, username, password, confirmation);
  console.log(
    "Contraseña restablecida. Se cerraron las sesiones de esa cuenta.",
  );
} catch (error) {
  hidden = false;
  const messages = {
    ER_ACCESS_DENIED_ERROR: "MySQL rechazó las credenciales del .env.",
    ECONNREFUSED: "No se pudo conectar a MySQL. Revisá el servicio.",
    ER_NO_SUCH_TABLE:
      "Faltan las tablas del modelo original. Revisá las migraciones.",
  };
  console.error(
    ["INVALID_INPUT", "USER_NOT_FOUND"].includes(error.code)
      ? error.message
      : (messages[error.code] ??
          "No se pudo restablecer la contraseña. Revisá conexión y configuración; no compartas credenciales."),
  );
  process.exitCode = 1;
} finally {
  hidden = false;
  input.close();
  await connection?.end();
}
