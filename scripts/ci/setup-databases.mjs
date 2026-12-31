import { mysqlSecurity } from "../../apps/backend/scripts/mysql-security.mjs";
// #==========# BASES DESECHABLES DEL RUNNER; NUNCA DEL_SOL_DEV #==========#
import { readFile, mkdir, appendFile } from "node:fs/promises";
import { provisionBackupAccounts } from "../../apps/backend/scripts/setup-backup-account-core.mjs";
import mysql from "mysql2/promise";
if (
  process.env.GITHUB_ACTIONS !== "true" ||
  process.env.CI !== "true" ||
  process.env.DB_HOST !== "127.0.0.1"
) {
  throw Error(
    "Este instalador solo se ejecuta dentro del runner de GitHub Actions.",
  );
}
const databases = [
  "del_sol_ci",
  "del_sol_ci_browser",
  "del_sol_backup_ci",
  "del_sol_stock_test_000000000001",
];
const user = "del_sol_ci";
if (
  process.env.DB_USER !== user ||
  !process.env.CI_MYSQL_ROOT_PASSWORD ||
  !process.env.DB_PASSWORD
) {
  throw Error("Falta la configuración exclusiva de MySQL para CI.");
}
const admin = await mysql.createConnection({
  ...mysqlSecurity(),
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT),
  user: "root",
  password: process.env.CI_MYSQL_ROOT_PASSWORD,
  multipleStatements: true,
});
try {
  const source = await readFile(
    new URL("../../database/setup-fresh-development.sql", import.meta.url),
    "utf8",
  );
  if (!source.includes("DELIMITER $$") || !source.includes("END$$"))
    throw Error("Revisar el formato del instalador SQL.");
  for (const name of databases) {
    // Nombres constantes: el SQL de desarrollo se adapta sin aceptar un destino arbitrario.
    const sql = source
      .replaceAll("del_sol_dev", name)
      .replace(/^DELIMITER.*$/gm, "")
      .replaceAll("END$$", "END;");
    await admin.query(sql);
    const [tables] = await admin.execute(
      "SELECT COUNT(*) AS total FROM information_schema.tables WHERE table_schema=?",
      [name],
    );
    if (tables[0].total !== 45)
      throw Error("El esquema de CI no coincide con las 45 tablas esperadas.");
    console.log(`Esquema instalado: ${name} (45 tablas).`);
  }
  await admin.query("CREATE USER ?@'%' IDENTIFIED BY ?", [
    user,
    process.env.DB_PASSWORD,
  ]);
  for (const name of databases)
    await admin.query(
      `GRANT SELECT,INSERT,UPDATE,DELETE ON \`${name}\`.* TO ?@'%'`,
      [user],
    );
  const backupAccounts = await provisionBackupAccounts(admin, {
    database: "del_sol_backup_ci",
    appUser: user,
    appHost: "%",
  });
  for (const [name, value] of Object.entries(backupAccounts)) {
    if (name.endsWith("PASSWORD")) console.log("::add-mask::" + value);
    await appendFile(process.env.GITHUB_ENV, `CI_${name}=${value}\n`);
  }
  await mkdir(new URL("../../test-results/", import.meta.url), {
    recursive: true,
  });
  console.log("Usuario de pruebas preparado con permisos de datos, sin DDL.");
} finally {
  await admin.end();
}
