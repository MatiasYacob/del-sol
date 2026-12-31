// #==========# CATÁLOGO PRIVADO FUERA DE MYSQL Y ESCRITURAS ATÓMICAS #==========#
import {
  createHmac,
  randomBytes,
  randomUUID,
  timingSafeEqual,
} from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
  unlinkSync,
  readdirSync,
  statSync,
} from "node:fs";
import { resolve, join } from "node:path";
import { fileURLToPath } from "node:url";
const BACKEND_HOME = fileURLToPath(new URL("../../", import.meta.url));

export type BackupJob = {
  id: string;
  kind: "backup" | "prepare" | "activate" | "import";
  state: "queued" | "running" | "success" | "failed" | "interrupted";
  stage: string;
  createdAt: string;
  updatedAt: string;
  actorId: string | null;
  actorName: string;
  requestId: string;
  backupId?: string;
  preparedId?: string;
  candidate?: string;
  sourceDatabase?: string;
  safetyId?: string;
  note: string;
  error?: string;
  inputFile?: string;
  pid?: number;
  inputKey?: string;
  consumedAt?: string;
};
export type BackupManifest = {
  format: 1;
  id: string;
  createdAt: string;
  schemaVersion: "015";
  schemaHash: string;
  tables: string[];
  sha256: string;
  bytes: number;
  origin: "manual" | "automatic" | "safety";
};
export type BackupRecord = BackupManifest & {
  verifiedAt: string;
  restoredAt?: string;
  actorName: string;
  retained?: boolean;
};
export type BackupSettings = {
  enabled: boolean;
  hour: string;
  keep: number;
  version: number;
  lastAttemptDay: string | null;
};
export type ActiveDatabase = {
  database: string;
  previous: string;
  activatedAt: string;
  jobId: string;
};
export const alive = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === "EPERM";
  }
};
export function backupId(value: unknown): string {
  if (
    typeof value !== "string" ||
    !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(
      value,
    )
  )
    throw Error("Identificador de copia inválido.");
  return value;
}
export class BackupStore {
  readonly root: string;
  readonly base: string;
  readonly prefix: string;
  constructor(
    private readonly env: Record<string, string | undefined> = process.env,
  ) {
    this.base = env.DB_NAME ?? "";
    if (!/^[a-zA-Z0-9_]{1,48}$/.test(this.base))
      throw Error("DB_NAME no admite un nombre seguro para recuperación.");
    this.prefix = this.base.slice(0, 30) + "_r_";
    this.root = resolve(
      BACKEND_HOME,
      env.BACKUP_DIRECTORY || join("backups", this.base),
    );
  }
  file(...parts: string[]) {
    return join(this.root, ...parts);
  }
  init() {
    for (const folder of ["", "copies", "jobs", "requests", "work"])
      mkdirSync(this.file(folder), { recursive: true, mode: 0o700 });
    if (!existsSync(this.keyFile)) {
      if (this.env.BACKUP_SIGNING_KEY_FILE)
        throw Error(
          "No se encontró la clave privada configurada para las copias.",
        );
      try {
        writeFileSync(this.keyFile, randomBytes(32).toString("hex"), {
          flag: "wx",
          mode: 0o600,
        });
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
      }
    }
    this.key();
  }
  get keyFile() {
    return resolve(
      BACKEND_HOME,
      this.env.BACKUP_SIGNING_KEY_FILE || this.file(".backup-key"),
    );
  }
  private key() {
    const key = readFileSync(this.keyFile, "utf8").trim();
    if (!/^[a-f0-9]{64}$/.test(key))
      throw Error("La clave privada de copias no es válida.");
    return Buffer.from(key, "hex");
  }
  sign(data: unknown) {
    return createHmac("sha256", this.key())
      .update(JSON.stringify(data))
      .digest("hex");
  }
  valid(data: unknown, signature: unknown) {
    if (typeof signature !== "string" || !/^[a-f0-9]{64}$/.test(signature))
      return false;
    return timingSafeEqual(
      Buffer.from(this.sign(data), "hex"),
      Buffer.from(signature, "hex"),
    );
  }
  write(path: string, value: unknown) {
    const temp = path + "." + randomUUID() + ".tmp";
    writeFileSync(temp, JSON.stringify(value, null, 2), {
      flag: "wx",
      mode: 0o600,
    });
    renameSync(temp, path);
  }
  read<T>(path: string): T | null {
    try {
      return JSON.parse(readFileSync(path, "utf8"));
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw e;
    }
  }
  signed<T>(path: string): T | null {
    const value = this.read<{ data: T; signature: string }>(path);
    if (!value) return null;
    if (!this.valid(value.data, value.signature))
      throw Error(
        "El registro de recuperación no supera la comprobación de integridad.",
      );
    return value.data;
  }
  writeSigned(path: string, data: unknown) {
    this.write(path, { data, signature: this.sign(data) });
  }
  active(): ActiveDatabase | null {
    const data = this.signed<ActiveDatabase>(this.file("active.json"));
    if (
      data &&
      (!this.allowedDatabase(data.database) ||
        !this.allowedDatabase(data.previous))
    )
      throw Error("Destino de recuperación no permitido.");
    return data;
  }
  allowedDatabase(name: string) {
    return (
      name === this.base ||
      (name.startsWith(this.prefix) &&
        /^[a-f0-9]{12}$/.test(name.slice(this.prefix.length)))
    );
  }
  job(id: string) {
    return this.signed<BackupJob>(this.file("jobs", backupId(id) + ".json"));
  }
  saveJob(job: BackupJob) {
    job.updatedAt = new Date().toISOString();
    this.writeSigned(this.file("jobs", backupId(job.id) + ".json"), job);
  }
  jobs() {
    return this.list<BackupJob>("jobs").sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt),
    );
  }
  records() {
    return this.list<BackupRecord>("copies").sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt),
    );
  }
  record(id: string) {
    return this.signed<BackupRecord>(
      this.file("copies", backupId(id) + ".json"),
    );
  }
  saveRecord(record: BackupRecord) {
    this.writeSigned(
      this.file("copies", backupId(record.id) + ".json"),
      record,
    );
  }
  private list<T>(dir: string): T[] {
    if (!existsSync(this.file(dir))) return [];
    return readdirSync(this.file(dir))
      .filter((n) => /^[a-f0-9-]{36}\.json$/.test(n))
      .map((n) => this.signed<T>(this.file(dir, n))!)
      .filter(Boolean);
  }
  settings(): BackupSettings {
    return (
      this.signed<BackupSettings>(this.file("settings.json")) ?? {
        enabled: false,
        hour: "02:00",
        keep: 7,
        version: 0,
        lastAttemptDay: null,
      }
    );
  }
  saveSettings(value: BackupSettings) {
    this.writeSigned(this.file("settings.json"), value);
  }
  acquire(jobId: string) {
    const path = this.file("job.lock");
    const current = this.read<{ id: string; pid: number }>(path);
    if (current && alive(current.pid))
      throw Error("Ya hay una tarea de copias o recuperación en ejecución.");
    if (current) {
      const job = this.job(current.id);
      if (job && ["running", "queued"].includes(job.state)) {
        job.state = "interrupted";
        job.stage = "Interrumpida: revisar antes de reintentar";
        this.saveJob(job);
      }
      unlinkSync(path);
    }
    writeFileSync(path, JSON.stringify({ id: jobId, pid: process.pid }), {
      flag: "wx",
      mode: 0o600,
    });
  }
  claim(jobId: string) {
    const lock = this.read<{ id: string }>(this.file("job.lock"));
    if (lock?.id !== jobId) throw Error("La tarea perdió su bloqueo.");
    this.write(this.file("job.lock"), { id: jobId, pid: process.pid });
  }
  release(jobId: string) {
    const path = this.file("job.lock");
    if (this.read<{ id: string }>(path)?.id === jobId) unlinkSync(path);
  }
  maintenance() {
    const state = this.signed<{ jobId: string; pid: number }>(
      this.file("maintenance.json"),
    );
    if (state && !alive(state.pid)) return { ...state, interrupted: true };
    return state;
  }
  assertAvailable(path: string) {
    const allowed =
      /\/(?:health(?:\/database)?|backups\/trabajos\/[a-f0-9-]{36})\/?$/.test(
        path,
      );
    if (!allowed && this.maintenance())
      throw Error(
        "El sistema está en mantenimiento por recuperación. Intentá nuevamente al terminar.",
      );
    return allowed;
  }
  setMaintenance(jobId: string) {
    this.writeSigned(this.file("maintenance.json"), {
      jobId,
      pid: process.pid,
    });
  }
  clearMaintenance(jobId: string) {
    const path = this.file("maintenance.json");
    if (this.signed<{ jobId: string }>(path)?.jobId === jobId) unlinkSync(path);
  }
  enter(path: string) {
    const allowed = this.assertAvailable(path);
    if (allowed || !existsSync(this.file("requests"))) return () => {};
    const marker = this.file("requests", `${process.pid}-${randomUUID()}.json`);
    writeFileSync(marker, JSON.stringify({ pid: process.pid }), {
      flag: "wx",
      mode: 0o600,
    });
    try {
      this.assertAvailable(path);
    } catch (e) {
      unlinkSync(marker);
      throw e;
    }
    return () => {
      try {
        unlinkSync(marker);
      } catch {}
    };
  }
  async drain() {
    const until = Date.now() + 120000;
    while (true) {
      let pending = 0;
      for (const name of readdirSync(this.file("requests"))) {
        const p = this.file("requests", name);
        const row = this.read<{ pid: number }>(p);
        if (!row) continue;
        if (!alive(row.pid)) {
          try {
            unlinkSync(p);
          } catch {}
        } else pending++;
      }
      if (!pending) return;
      if (Date.now() > until)
        throw Error(
          "Quedan operaciones en curso. No se activó la recuperación.",
        );
      await new Promise((r) => setTimeout(r, 250));
    }
  }
  archive(id: string) {
    return this.file("copies", backupId(id) + ".dsbackup");
  }
  diskSize(id: string) {
    return statSync(this.archive(id)).size;
  }
}
