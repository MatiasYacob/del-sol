// #==========# MYSQL NATIVO, FLUJOS LIMITADOS Y ARCHIVOS AUTENTICADOS #==========#
import {
  createConnection,
  type Connection,
  type RowDataPacket,
} from "mysql2/promise";
import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
import { existsSync, createReadStream, createWriteStream } from "node:fs";
import { open, stat, writeFile, unlink } from "node:fs/promises";
import { dirname, join, resolve, delimiter } from "node:path";
import { createGzip, createGunzip } from "node:zlib";
import { Transform, type Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { BackupStore, backupId, type BackupManifest } from "./backup.store.js";
import { mysqlSecurity } from "../../scripts/mysql-security.mjs";

export const MAX_BACKUP_BYTES = 512 * 1024 * 1024;
const MAGIC = "DELSOL-BACKUP-1\n";
export const quoteId = (value: string) =>
  "`" + value.replaceAll("`", "``") + "`";
export function nativePath(
  kind: "dump" | "client",
  env: Record<string, string | undefined>,
) {
  const configured =
    env[kind === "dump" ? "MYSQLDUMP_PATH" : "MYSQL_CLIENT_PATH"];
  if (configured) return existsSync(configured) ? resolve(configured) : null;
  const name =
    (kind === "dump" ? "mysqldump" : "mysql") +
    (process.platform === "win32" ? ".exe" : "");
  const paths = (process.env.PATH ?? "")
    .split(delimiter)
    .map((p) => join(p, name));
  if (process.platform === "win32")
    paths.unshift(
      join(
        process.env.ProgramFiles ?? "C:/Program Files",
        "MySQL",
        "MySQL Server 8.0",
        "bin",
        name,
      ),
    );
  return paths.find((p) => existsSync(p)) ?? null;
}
export async function dbConnection(
  env: Record<string, string | undefined>,
  database?: string,
  restore = false,
) {
  const user = restore
    ? env.RESTORE_DB_USER
    : env.BACKUP_DB_USER || env.DB_USER;
  const password = restore
    ? env.RESTORE_DB_PASSWORD
    : env.BACKUP_DB_USER
      ? env.BACKUP_DB_PASSWORD
      : env.DB_PASSWORD;
  if (!user || password === undefined)
    throw Error("Falta configurar la cuenta técnica de recuperación.");
  return createConnection({
    ...mysqlSecurity(env.DB_SERVER_PUBLIC_KEY_FILE),
    host: env.DB_HOST,
    port: Number(env.DB_PORT || 3306),
    user,
    password,
    database,
    charset: "utf8mb4",
    timezone: "Z",
    connectTimeout: 10000,
    multipleStatements: false,
  });
}
export async function schemaInfo(c: Connection, database: string) {
  const [tables] = await c.execute<RowDataPacket[]>(
    "SELECT TABLE_NAME AS name,ENGINE AS engine,TABLE_TYPE AS type FROM information_schema.TABLES WHERE TABLE_SCHEMA=? ORDER BY TABLE_NAME",
    [database],
  );
  if (
    tables.length !== 44 ||
    tables.some((t) => t.type !== "BASE TABLE" || t.engine !== "InnoDB")
  )
    throw Error(
      "El esquema no coincide con las 44 tablas InnoDB de esta versión.",
    );
  const [columns] = await c.execute<RowDataPacket[]>(
    "SELECT TABLE_NAME,COLUMN_NAME,ORDINAL_POSITION,COLUMN_TYPE,IS_NULLABLE,COLUMN_DEFAULT,EXTRA,CHARACTER_SET_NAME,COLLATION_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=? ORDER BY TABLE_NAME,ORDINAL_POSITION",
    [database],
  );
  const [keys] = await c.execute<RowDataPacket[]>(
    "SELECT TABLE_NAME,CONSTRAINT_NAME,COLUMN_NAME,ORDINAL_POSITION,REFERENCED_TABLE_NAME,REFERENCED_COLUMN_NAME FROM information_schema.KEY_COLUMN_USAGE WHERE TABLE_SCHEMA=? ORDER BY TABLE_NAME,CONSTRAINT_NAME,ORDINAL_POSITION",
    [database],
  );
  const [checks] = await c.execute<RowDataPacket[]>(
    "SELECT CONSTRAINT_NAME,CHECK_CLAUSE FROM information_schema.CHECK_CONSTRAINTS WHERE CONSTRAINT_SCHEMA=? ORDER BY CONSTRAINT_NAME",
    [database],
  );
  const [indexes] = await c.execute<RowDataPacket[]>(
    "SELECT TABLE_NAME,INDEX_NAME,NON_UNIQUE,SEQ_IN_INDEX,COLUMN_NAME,SUB_PART,INDEX_TYPE FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=? ORDER BY TABLE_NAME,INDEX_NAME,SEQ_IN_INDEX",
    [database],
  );
  for (const [table, field] of [
    ["TRIGGERS", "TRIGGER_SCHEMA"],
    ["ROUTINES", "ROUTINE_SCHEMA"],
    ["EVENTS", "EVENT_SCHEMA"],
  ]) {
    const [objects] = await c.execute<RowDataPacket[]>(
      `SELECT COUNT(*) AS n FROM information_schema.${table} WHERE ${field}=?`,
      [database],
    );
    if (Number(objects[0].n))
      throw Error(
        "Esta versión admite el esquema de tablas de Del Sol, sin rutinas, eventos o triggers añadidos externamente.",
      );
  }
  const [server] = await c.query<RowDataPacket[]>(
    "SELECT @@lower_case_table_names AS names",
  );
  const hash = createHash("sha256")
    .update(
      JSON.stringify({
        columns,
        keys,
        checks,
        indexes,
        names: server[0].names,
      }),
    )
    .digest("hex");
  return { hash, tables: tables.map((t) => String(t.name)), keys };
}
export async function validateRecovery(
  c: Connection,
  database: string,
  schemaHash: string,
) {
  const info = await schemaInfo(c, database);
  if (info.hash !== schemaHash)
    throw Error(
      "La estructura o la configuración de mayúsculas no coincide con la copia.",
    );
  const [admins] = await c.query<RowDataPacket[]>(
    "SELECT COUNT(*) AS n FROM Usuario u JOIN Rol r ON r.Id=u.Id_Rol JOIN usuario_seguridad s ON s.usuario_id=u.Id WHERE r.Descripción='Administrador del sistema' AND s.activo=1 AND u.Contraseña LIKE '$argon2id$%'",
  );
  if (!Number(admins[0].n))
    throw Error(
      "La copia no tiene un administrador activo con credenciales compatibles.",
    );
  const groups = new Map<string, RowDataPacket[]>();
  for (const k of info.keys.filter((k) => k.REFERENCED_TABLE_NAME)) {
    const id = k.TABLE_NAME + ":" + k.CONSTRAINT_NAME;
    groups.set(id, [...(groups.get(id) ?? []), k]);
  }
  for (const keys of groups.values()) {
    const joinOn = keys
      .map(
        (k) =>
          `c.${quoteId(k.COLUMN_NAME)}=p.${quoteId(k.REFERENCED_COLUMN_NAME)}`,
      )
      .join(" AND ");
    const notNull = keys
      .map((k) => `c.${quoteId(k.COLUMN_NAME)} IS NOT NULL`)
      .join(" AND ");
    const [bad] = await c.query<RowDataPacket[]>(
      `SELECT 1 FROM ${quoteId(keys[0].TABLE_NAME)} c LEFT JOIN ${quoteId(keys[0].REFERENCED_TABLE_NAME)} p ON ${joinOn} WHERE ${notNull} AND p.${quoteId(keys[0].REFERENCED_COLUMN_NAME)} IS NULL LIMIT 1`,
    );
    if (bad.length)
      throw Error(
        "La copia contiene relaciones incompletas; no se permite activarla.",
      );
  }
  const counts: Record<string, number> = {};
  for (const table of info.tables) {
    const [rows] = await c.query<RowDataPacket[]>(
      `SELECT COUNT(*) AS n FROM ${quoteId(table)}`,
    );
    counts[table] = Number(rows[0].n);
  }
  return counts;
}
export function byteLimit(maximum: number) {
  let bytes = 0;
  return new Transform({
    transform(chunk, _encoding, callback) {
      bytes += chunk.length;
      callback(
        bytes > maximum
          ? Error("El archivo supera el límite permitido.")
          : null,
        chunk,
      );
    },
  });
}
function mysqlFailure(output: string) {
  if (/1045|1698/.test(output))
    return Error("MySQL rechazó las credenciales de la cuenta técnica.");
  if (/1044|1142|1227/.test(output))
    return Error(
      "La cuenta técnica no tiene los permisos necesarios para esta operación.",
    );
  if (/2002|2003|2013/.test(output))
    return Error("No se pudo mantener la conexión con MySQL.");
  return Error(
    "La herramienta MySQL no pudo completar la tarea. No se activó una restauración incompleta.",
  );
}
async function native(
  env: Record<string, string | undefined>,
  folder: string,
  kind: "dump" | "client",
  database: string,
  io: (child: ReturnType<typeof spawn>) => Promise<void>,
) {
  const binary = nativePath(kind, env);
  if (!binary)
    throw Error(
      "No se encontró la herramienta nativa de MySQL. Revisá MYSQLDUMP_PATH y MYSQL_CLIENT_PATH.",
    );
  const restore = kind === "client";
  const user = restore
    ? env.RESTORE_DB_USER
    : env.BACKUP_DB_USER || env.DB_USER;
  const password = restore
    ? env.RESTORE_DB_PASSWORD
    : env.BACKUP_DB_USER
      ? env.BACKUP_DB_PASSWORD
      : env.DB_PASSWORD;
  if (!user || password === undefined)
    throw Error("Falta configurar la cuenta técnica de MySQL.");
  const escape = (v: string) =>
    v
      .replaceAll("\\", "\\\\")
      .replaceAll('"', '\\"')
      .replaceAll("\n", "\\n")
      .replaceAll("\r", "\\r");
  const credentials = join(folder, "client-" + kind + ".cnf");
  await writeFile(
    credentials,
    `[client]\nuser="${escape(user)}"\npassword="${escape(password)}"\n`,
    { mode: 0o600, flag: "wx" },
  );
  const args = [
    `--defaults-extra-file=${credentials}`,
    "--protocol=TCP",
    `--host=${env.DB_HOST || "127.0.0.1"}`,
    `--port=${Number(env.DB_PORT || 3306)}`,
    "--default-character-set=utf8mb4",
  ];
  if (env.DB_SERVER_PUBLIC_KEY_FILE)
    args.push(`--server-public-key-path=${env.DB_SERVER_PUBLIC_KEY_FILE}`);
  if (kind === "dump")
    args.push(
      "--single-transaction",
      "--quick",
      "--no-tablespaces",
      "--set-gtid-purged=OFF",
      "--skip-triggers",
      "--hex-blob",
      "--column-statistics=0",
      database,
    );
  else
    args.push("--binary-mode=1", "--local-infile=0", `--database=${database}`);
  const child = spawn(binary, args, {
    shell: false,
    windowsHide: true,
    stdio: ["pipe", "pipe", "pipe"],
  });
  let output = "";
  child.stderr!.on("data", (chunk) => {
    if (output.length < 16000) output += chunk.toString();
  });
  const done = new Promise<void>((res, rej) => {
    child.once("error", () =>
      rej(Error("No se pudo iniciar la herramienta nativa de MySQL.")),
    );
    child.once("close", (code) =>
      code === 0 ? res() : rej(mysqlFailure(output)),
    );
  });
  const timeout = setTimeout(() => child.kill(), 15 * 60 * 1000);
  timeout.unref();
  try {
    await Promise.all([done, io(child)]);
  } finally {
    clearTimeout(timeout);
    if (child.exitCode === null) child.kill();
    await unlink(credentials).catch(() => {});
  }
}
export async function dump(
  env: Record<string, string | undefined>,
  folder: string,
  database: string,
  target: string,
) {
  await native(env, folder, "dump", database, async (child) => {
    child.stdin!.end();
    await pipeline(
      child.stdout!,
      byteLimit(4 * 1024 * 1024 * 1024),
      createGzip(),
      byteLimit(MAX_BACKUP_BYTES),
      createWriteStream(target, { flags: "wx", mode: 0o600 }),
    );
  });
}
export async function importDump(
  env: Record<string, string | undefined>,
  folder: string,
  database: string,
  source: string,
  offset: number,
) {
  await native(env, folder, "client", database, async (child) => {
    child.stdout!.resume();
    await pipeline(
      createReadStream(source, { start: offset }),
      createGunzip(),
      byteLimit(4 * 1024 * 1024 * 1024),
      child.stdin!,
    );
  });
}
export async function payloadHash(path: string, start = 0) {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(path, { start }))
    hash.update(chunk);
  return hash.digest("hex");
}
export async function pack(
  store: BackupStore,
  manifest: BackupManifest,
  payload: string,
) {
  const target = store.archive(manifest.id);
  const handle = await open(target, "wx", 0o600);
  try {
    await handle.write(
      MAGIC +
        JSON.stringify({ manifest, signature: store.sign(manifest) }) +
        "\n",
    );
  } finally {
    await handle.close();
  }
  await pipeline(
    createReadStream(payload),
    createWriteStream(target, { flags: "a", mode: 0o600 }),
  );
}
export async function unpack(store: BackupStore, path: string) {
  const file = await open(path, "r");
  const buffer = Buffer.alloc(65536);
  let length: number;
  try {
    length = (await file.read(buffer, 0, buffer.length, 0)).bytesRead;
  } finally {
    await file.close();
  }
  const header = buffer.subarray(0, length);
  if (!header.subarray(0, MAGIC.length).equals(Buffer.from(MAGIC)))
    throw Error("El archivo no es una copia de Del Sol compatible.");
  const end = header.indexOf(10, MAGIC.length);
  if (end < 0) throw Error("La cabecera de la copia está incompleta.");
  let value: { manifest: BackupManifest; signature: string };
  try {
    value = JSON.parse(header.subarray(MAGIC.length, end).toString("utf8"));
  } catch {
    throw Error("La cabecera de la copia no es válida.");
  }
  const m = value.manifest;
  if (
    !m ||
    m.format !== 1 ||
    m.schemaVersion !== "014" ||
    !store.valid(m, value.signature)
  )
    throw Error(
      "La firma o la versión de la copia no es compatible con esta instalación.",
    );
  backupId(m.id);
  if (
    !/^[a-f0-9]{64}$/.test(m.schemaHash) ||
    !/^[a-f0-9]{64}$/.test(m.sha256) ||
    !Array.isArray(m.tables) ||
    m.tables.length !== 44 ||
    !Number.isSafeInteger(m.bytes) ||
    m.bytes > MAX_BACKUP_BYTES ||
    m.bytes < 1
  )
    throw Error("El manifiesto de la copia no es válido.");
  const size = (await stat(path)).size;
  if (
    size !== end + 1 + m.bytes ||
    (await payloadHash(path, end + 1)) !== m.sha256
  )
    throw Error("La copia está incompleta o fue modificada.");
  return { manifest: m, offset: end + 1 };
}
