// #==========# LOS ASISTENTES LOCALES SIGUEN LA BASE ACTIVADA POR RESTAURACIÓN #==========#
import { readFileSync, existsSync, writeFileSync, unlinkSync } from "node:fs";
import { resolve, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createHmac, timingSafeEqual, randomUUID } from "node:crypto";
const leases = new Set();
const BACKEND_HOME = fileURLToPath(new URL("../", import.meta.url));
process.once("exit", () => {
  for (const path of leases) {
    try {
      unlinkSync(path);
    } catch {}
  }
});
export function applicationDatabase(env = process.env) {
  const base = env.DB_NAME;
  if (!/^[a-zA-Z0-9_]{1,48}$/.test(base ?? ""))
    throw Error("Nombre de base no admitido.");
  const root = resolve(
    BACKEND_HOME,
    env.BACKUP_DIRECTORY || join("backups", base),
  );
  const maintenance = join(root, "maintenance.json");
  const check = () => {
    if (existsSync(maintenance))
      throw Error(
        "El sistema está en mantenimiento por recuperación. Terminá esa tarea antes de ejecutar este asistente.",
      );
  };
  check();
  // Mantener la operación local visible al drenaje hasta que termine el proceso.
  const requests = join(root, "requests");
  if (existsSync(requests)) {
    const lease = join(requests, `${process.pid}-${randomUUID()}.json`);
    writeFileSync(lease, JSON.stringify({ pid: process.pid }), {
      flag: "wx",
      mode: 0o600,
    });
    leases.add(lease);
    try {
      check();
    } catch (error) {
      unlinkSync(lease);
      leases.delete(lease);
      throw error;
    }
  }
  const path = join(root, "active.json");
  if (!existsSync(path)) return base;
  const { data, signature } = JSON.parse(readFileSync(path, "utf8"));
  const rawKey = readFileSync(
    resolve(
      BACKEND_HOME,
      env.BACKUP_SIGNING_KEY_FILE || join(root, ".backup-key"),
    ),
    "utf8",
  ).trim();
  if (!/^[a-f0-9]{64}$/.test(rawKey) || !/^[a-f0-9]{64}$/.test(signature ?? ""))
    throw Error("No se pudo verificar el destino activo.");
  const expected = createHmac("sha256", Buffer.from(rawKey, "hex"))
    .update(JSON.stringify(data))
    .digest();
  if (!timingSafeEqual(expected, Buffer.from(signature, "hex")))
    throw Error("No se pudo verificar el destino activo.");
  const prefix = base.slice(0, 30) + "_r_",
    name = data?.database;
  if (
    name !== base &&
    !(
      typeof name === "string" &&
      name.startsWith(prefix) &&
      /^[a-f0-9]{12}$/.test(name.slice(prefix.length))
    )
  )
    throw Error("Destino de recuperación no permitido.");
  return name;
}
