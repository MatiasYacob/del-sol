// #==========# PREPARACIÓN LOCAL; LA CLAVE ADMINISTRADORA NUNCA SE GUARDA #==========#
import { loadEnvFile } from "node:process";
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { fileURLToPath } from "node:url";
import {
  readFile,
  writeFile,
  copyFile,
  mkdir,
  rename,
  unlink,
} from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { join, resolve } from "node:path";
import mysql from "mysql2/promise";
import { mysqlSecurity } from "./mysql-security.mjs";
import { provisionBackupAccounts } from "./setup-backup-account-core.mjs";
const envFile = fileURLToPath(new URL("../.env", import.meta.url));
let hidden = false,
  admin,
  app;
let preparedAccounts,
  appHost,
  committed = false;
const temporaryEnv = envFile + ".backups-" + randomUUID() + ".tmp";
const output = new Writable({
  write(chunk, encoding, done) {
    if (!hidden) process.stdout.write(chunk, encoding);
    done();
  },
});
const input = createInterface({ input: process.stdin, output, terminal: true });
try {
  loadEnvFile(envFile);
  if (process.env.RESTORE_DB_USER || process.env.BACKUP_DB_USER)
    throw Error("Ya hay cuentas de copias configuradas. No se reemplazaron.");
  const user =
    (await input.question("Usuario administrador de MySQL (root): ")).trim() ||
    "root";
  process.stdout.write("Contraseña de MySQL (no se muestra): ");
  hidden = true;
  const password = await input.question("");
  hidden = false;
  process.stdout.write("\n");
  const connection = {
    ...mysqlSecurity(),
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT || 3306),
  };
  app = await mysql.createConnection({
    ...connection,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
  });
  const [[identity]] = await app.query("SELECT CURRENT_USER() AS account");
  const split = identity.account.lastIndexOf("@");
  admin = await mysql.createConnection({ ...connection, user, password });
  appHost = identity.account.slice(split + 1);
  const accounts = (preparedAccounts = await provisionBackupAccounts(admin, {
    database: process.env.DB_NAME,
    appUser: identity.account.slice(0, split),
    appHost,
  }));
  const directory = resolve(
    process.env.BACKUP_DIRECTORY ||
      join(
        fileURLToPath(new URL("..", import.meta.url)),
        "backups",
        process.env.DB_NAME,
      ),
  );
  await mkdir(directory, { recursive: true, mode: 0o700 });
  await copyFile(envFile, join(directory, "environment-before-setup.env"));
  const content = await readFile(envFile, "utf8");
  const additions = {
    ...accounts,
    BACKUP_DIRECTORY: directory.replaceAll("\\", "/"),
  };
  const names = Object.keys(additions);
  const retained = content
    .split(/\r?\n/)
    .filter((line) => !names.some((name) => line.startsWith(name + "=")))
    .join("\n");
  await writeFile(
    temporaryEnv,
    retained.trimEnd() +
      "\n\n#==========# CUENTAS PRIVADAS DE BACKUP Y RECUPERACIÓN #==========#\n" +
      Object.entries(additions)
        .map(([k, v]) => `${k}="${v}"`)
        .join("\n") +
      "\n",
    { mode: 0o600, flag: "wx" },
  );
  await rename(temporaryEnv, envFile);
  committed = true;
  console.log(
    "Cuentas técnicas y carpeta configuradas. La cuenta habitual mantiene permisos de datos. Reiniciá el backend.",
  );
} catch (e) {
  hidden = false;
  if (preparedAccounts && !committed && admin) {
    for (const user of [
      preparedAccounts.BACKUP_DB_USER,
      preparedAccounts.RESTORE_DB_USER,
    ])
      await admin.query("DROP USER ?@?", [user, appHost]).catch(() => {});
  }
  console.error(
    e.code
      ? "No se pudo preparar la cuenta técnica. Revisá el acceso administrador de MySQL."
      : e.message,
  );
  process.exitCode = 1;
} finally {
  await unlink(temporaryEnv).catch(() => {});
  await app?.end();
  await admin?.end();
  input.close();
}
