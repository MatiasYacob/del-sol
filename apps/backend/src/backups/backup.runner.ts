// #==========# DOS FASES: PREPARAR SIN TOCAR LA BASE ACTIVA Y ACTIVAR CON DRENAJE #==========#
import { randomBytes, randomUUID } from "node:crypto";
import { mkdir, stat, rename, unlink } from "node:fs/promises";
import { join } from "node:path";
import { type Connection, type RowDataPacket } from "mysql2/promise";
import {
  BackupStore,
  type BackupJob,
  type BackupManifest,
  type BackupRecord,
} from "./backup.store.js";
import {
  dbConnection,
  schemaInfo,
  validateRecovery,
  dump,
  pack,
  unpack,
  payloadHash,
  importDump,
  quoteId,
} from "./backup.native.js";

export function safeBackupError(error: unknown) {
  const e = error as { code?: string; message?: string };
  if (
    e?.code === "ER_ACCESS_DENIED_ERROR" ||
    e?.code === "ER_DBACCESS_DENIED_ERROR" ||
    e?.code === "ER_TABLEACCESS_DENIED_ERROR"
  )
    return "La cuenta técnica no tiene acceso o permisos suficientes. Revisá su configuración.";
  if (
    ["ECONNREFUSED", "ETIMEDOUT", "PROTOCOL_CONNECTION_LOST"].includes(
      e?.code ?? "",
    )
  )
    return "No se pudo conectar con MySQL para completar la tarea.";
  if (e?.code)
    return "No se pudo completar la tarea. Revisá el servicio, los permisos y el espacio disponible.";
  const text = e?.message ?? "";
  return /^(La |El |No |Falta |Quedan |Destino |Ya |Identificador |Esta |MySQL )/.test(
    text,
  )
    ? text.slice(0, 350)
    : "No se pudo completar la tarea de respaldo o recuperación.";
}
function unavailableOrigin(error: unknown, damaged = false) {
  const e = error as { code?: string; message?: string };
  return (
    [
      "ECONNREFUSED",
      "ETIMEDOUT",
      "ER_BAD_DB_ERROR",
      "PROTOCOL_CONNECTION_LOST",
    ].includes(e?.code ?? "") ||
    (damaged &&
      (e?.code === "ER_NO_SUCH_TABLE" ||
        e?.message ===
          "El esquema no coincide con las 45 tablas InnoDB de esta versión."))
  );
}
export async function backupAudit(
  c: Connection,
  job: BackupJob,
  action: string,
  after: Record<string, unknown>,
) {
  // La restauración conserva el nombre del actor de origen, sin atribuirle un ID de la base antigua a otra persona.
  await c.execute(
    "INSERT INTO auditoria_eventos(fecha_ms,actor_id,actor_nombre,modulo,accion,registro_id,detalle) VALUES (?, ?, ?, 'backups', ?, 0, ?)",
    [
      Date.now(),
      action === "restaurar" ? 0 : Number(job.actorId ?? 0),
      job.actorName.slice(0, 50),
      action,
      JSON.stringify({
        before: null,
        after: {
          jobId: job.id,
          kind: job.kind,
          backupId: job.backupId ?? null,
          sourceActorId: job.actorId,
          ...after,
        },
      }),
    ],
  );
}
export class BackupRunner {
  readonly store: BackupStore;
  constructor(
    private readonly env: Record<string, string | undefined> = process.env,
  ) {
    this.store = new BackupStore(env);
  }
  private active() {
    return this.store.active()?.database ?? this.store.base;
  }
  private stage(job: BackupJob, stage: string) {
    job.stage = stage;
    this.store.saveJob(job);
  }
  private async actor(job: BackupJob, database = this.active()) {
    if (job.actorId === null) return;
    const c = await dbConnection(
      { ...this.env, BACKUP_DB_USER: undefined, BACKUP_DB_PASSWORD: undefined },
      database,
    );
    try {
      const [r] = await c.execute<RowDataPacket[]>(
        "SELECT u.Nombre FROM Usuario u JOIN usuario_seguridad s ON s.usuario_id=u.Id JOIN Rol r ON r.Id=u.Id_Rol WHERE u.Id=? AND s.activo=1 AND r.Descripción='Administrador del sistema'",
        [job.actorId],
      );
      if (!r.length || r[0].Nombre !== job.actorName)
        throw Error(
          "La cuenta que inició la tarea ya no tiene permisos de administrador.",
        );
    } finally {
      await c.end();
    }
  }
  private async sourceAudit(
    job: BackupJob,
    action: string,
    after: Record<string, unknown>,
  ) {
    let c: Connection | undefined;
    try {
      c = await dbConnection(
        {
          ...this.env,
          BACKUP_DB_USER: undefined,
          BACKUP_DB_PASSWORD: undefined,
        },
        this.active(),
      );
      await backupAudit(c, job, action, after);
    } catch (error) {
      const unavailable = unavailableOrigin(
        error,
        job.note === "RECUPERAR_ORIGEN_INACCESIBLE",
      );
      if (job.actorId !== null || !unavailable) throw error;
      // La operación local permanece en el registro firmado cuando el origen no acepta conexiones.
    } finally {
      await c?.end();
    }
  }
  async run(id: string) {
    this.store.init();
    const job = this.store.job(id);
    if (!job || job.state !== "queued")
      throw Error("La tarea no está pendiente.");
    this.store.claim(id);
    job.pid = process.pid;
    job.state = "running";
    this.store.saveJob(job);
    const folder = this.store.file("work", id);
    try {
      await mkdir(folder, { recursive: true, mode: 0o700 });
      await this.actor(job);
      if (job.kind === "backup")
        await this.create(
          job,
          folder,
          job.actorId === null && job.actorName === "Programación automática"
            ? "automatic"
            : "manual",
        );
      if (job.kind === "prepare") await this.prepare(job, folder);
      if (job.kind === "activate") await this.activate(job, folder);
      if (job.kind === "import") await this.import(job);
      job.state = "success";
      job.stage =
        job.kind === "activate"
          ? "Recuperación activada. Volvé a iniciar sesión con las credenciales de la copia."
          : job.kind === "prepare"
            ? "Copia restaurada y verificada; pendiente de activación"
            : "Tarea completada";
      await this.retention().catch(() => {});
    } catch (error) {
      job.state = "failed";
      job.error = safeBackupError(error);
      job.stage = "La tarea no se completó; consultá el detalle";
    } finally {
      this.store.clearMaintenance(id);
      // Solo archivos de trabajo conocidos; nunca borrar bases o carpetas calculadas recursivamente.
      for (const name of ["payload.gz", "client-dump.cnf", "client-client.cnf"])
        await unlink(join(folder, name)).catch(() => {});
      if (job.inputFile)
        await unlink(this.store.file("work", job.inputFile)).catch(() => {});
      this.store.release(id);
      // Publicar un estado terminal únicamente cuando mantenimiento y limpieza terminaron.
      this.store.saveJob(job);
    }
    return job;
  }
  private async create(
    job: BackupJob,
    folder: string,
    origin: BackupManifest["origin"],
  ): Promise<BackupRecord> {
    const database = this.active();
    this.stage(
      job,
      origin === "safety"
        ? "Creando respaldo de seguridad de la base actual"
        : "Creando copia consistente de MySQL",
    );
    const c = await dbConnection(this.env, database);
    try {
      const info = await schemaInfo(c, database);
      const id = randomUUID();
      const payload = join(folder, "payload.gz");
      await dump(this.env, folder, database, payload);
      if ((await schemaInfo(c, database)).hash !== info.hash)
        throw Error(
          "La estructura cambió durante la copia. No se publicó el respaldo.",
        );
      const manifest: BackupManifest = {
        format: 1,
        id,
        createdAt: new Date().toISOString(),
        schemaVersion: "015",
        schemaHash: info.hash,
        tables: info.tables,
        sha256: await payloadHash(payload),
        bytes: (await stat(payload)).size,
        origin,
      };
      await pack(this.store, manifest, payload);
      await unpack(this.store, this.store.archive(id));
      const record: BackupRecord = {
        ...manifest,
        verifiedAt: new Date().toISOString(),
        actorName: job.actorName,
      };
      this.store.saveRecord(record);
      if (origin === "safety") job.safetyId = id;
      else job.backupId = id;
      this.store.saveJob(job);
      // El catálogo firmado sobrevive incluso si la auditoría SQL no puede escribirse.
      const audit = await dbConnection(
        {
          ...this.env,
          BACKUP_DB_USER: undefined,
          BACKUP_DB_PASSWORD: undefined,
        },
        database,
      );
      try {
        await backupAudit(audit, job, "respaldar", {
          id,
          origin,
          bytes: manifest.bytes,
          verifiedAt: record.verifiedAt,
        });
      } finally {
        await audit.end();
      }
      await unlink(payload);
      return record;
    } finally {
      await c.end();
    }
  }
  private async prepare(job: BackupJob, folder: string) {
    if (!job.backupId) throw Error("Falta seleccionar la copia.");
    this.stage(job, "Validando firma, tamaño y contenido de la copia");
    const source = this.store.archive(job.backupId);
    const { manifest, offset } = await unpack(this.store, source);
    // Una base disponible debe tener exactamente la misma versión de estructura.
    let live: Connection | undefined;
    try {
      live = await dbConnection(this.env, this.active());
    } catch (e) {
      if (job.actorId !== null) throw e;
    }
    if (live) {
      try {
        let info: Awaited<ReturnType<typeof schemaInfo>> | undefined;
        try {
          info = await schemaInfo(live, this.active());
        } catch (error) {
          if (
            !(
              job.actorId === null &&
              job.note === "RECUPERAR_ORIGEN_INACCESIBLE" &&
              unavailableOrigin(error, true)
            )
          )
            throw error;
        }
        if (info && info.hash !== manifest.schemaHash)
          throw Error(
            "La copia pertenece a otra estructura. No se permite activarla sobre esta versión.",
          );
      } finally {
        await live.end();
      }
    }
    const candidate = this.store.prefix + randomBytes(6).toString("hex");
    const c = await dbConnection(this.env, undefined, true);
    try {
      await c.query(
        `CREATE DATABASE ${quoteId(candidate)} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
      );
    } finally {
      await c.end();
    }
    job.candidate = candidate;
    this.stage(
      job,
      "Restaurando en una base independiente; la base actual sigue intacta",
    );
    await importDump(this.env, folder, candidate, source, offset);
    const recovered = await dbConnection(this.env, candidate, true);
    try {
      this.stage(
        job,
        "Comprobando estructura, relaciones y administrador de la copia",
      );
      const counts = await validateRecovery(
        recovered,
        candidate,
        manifest.schemaHash,
      );
      await recovered.query("DELETE FROM sesiones");
      this.store.writeSigned(
        this.store.file("work", job.id + "-validation.json"),
        {
          candidate,
          schemaHash: manifest.schemaHash,
          checkedAt: new Date().toISOString(),
          counts,
        },
      );
    } finally {
      await recovered.end();
    }
    // Evita activar una base a la que el usuario habitual de la API no puede acceder.
    const app = await dbConnection(
      { ...this.env, BACKUP_DB_USER: undefined, BACKUP_DB_PASSWORD: undefined },
      candidate,
    );
    try {
      await app.query("SELECT Id FROM Rol LIMIT 1");
    } finally {
      await app.end();
    }
    const record = this.store.record(job.backupId);
    if (record) {
      record.restoredAt = new Date().toISOString();
      this.store.saveRecord(record);
    }
    await this.sourceAudit(job, "verificar", {
      backupId: job.backupId,
      verifiedAt: new Date().toISOString(),
    });
  }
  private async activate(job: BackupJob, folder: string) {
    const prepared = job.preparedId && this.store.job(job.preparedId);
    if (
      !prepared ||
      prepared.kind !== "prepare" ||
      prepared.state !== "success" ||
      prepared.consumedAt ||
      !prepared.candidate ||
      !prepared.backupId ||
      !this.store.allowedDatabase(prepared.candidate)
    )
      throw Error(
        "La recuperación seleccionada no está preparada y verificada, o ya fue utilizada.",
      );
    if (prepared.candidate === this.active())
      throw Error("La copia seleccionada ya está activa.");
    job.backupId = prepared.backupId;
    job.candidate = prepared.candidate;
    const { manifest } = await unpack(
      this.store,
      this.store.archive(prepared.backupId),
    );
    this.stage(
      job,
      "Entrando en mantenimiento y esperando las operaciones en curso",
    );
    this.store.setMaintenance(job.id);
    await this.store.drain();
    await this.actor(job);
    const previous = this.active();
    // Sin copia de seguridad de origen, una activación web siempre se detiene.
    // El asistente local exige una opción explícita para recuperar un origen inaccesible.
    try {
      await this.create(job, folder, "safety");
    } catch (e) {
      const offline =
        job.actorId === null && job.note === "RECUPERAR_ORIGEN_INACCESIBLE";
      if (!offline || !unavailableOrigin(e, true)) throw e;
    }
    const candidate = await dbConnection(this.env, prepared.candidate, true);
    try {
      this.stage(job, "Verificando de nuevo la copia antes de activarla");
      await validateRecovery(
        candidate,
        prepared.candidate,
        manifest.schemaHash,
      );
      await candidate.query("DELETE FROM sesiones");
      await backupAudit(candidate, job, "restaurar", {
        backupId: prepared.backupId,
        safetyId: job.safetyId ?? null,
        sourceActorId: job.actorId,
        note: job.note,
      });
    } finally {
      await candidate.end();
    }
    const app = await dbConnection(
      { ...this.env, BACKUP_DB_USER: undefined, BACKUP_DB_PASSWORD: undefined },
      prepared.candidate,
    );
    try {
      await app.query("SELECT Id FROM Usuario LIMIT 1");
    } finally {
      await app.end();
    }
    // Punto único de activación: escritura atómica. Nunca DROP/RENAME de las tablas originales.
    prepared.consumedAt = new Date().toISOString();
    this.store.saveJob(prepared);
    this.store.writeSigned(this.store.file("active.json"), {
      database: prepared.candidate,
      previous,
      activatedAt: new Date().toISOString(),
      jobId: job.id,
    });
  }
  private async import(job: BackupJob) {
    if (!job.inputFile || !/^[a-f0-9-]{36}\.upload$/.test(job.inputFile))
      throw Error("El archivo de importación no es válido.");
    const path = this.store.file("work", job.inputFile);
    this.stage(
      job,
      "Comprobando el archivo importado, sin ejecutar su contenido",
    );
    const { manifest } = await unpack(this.store, path);
    const existing = this.store.record(manifest.id);
    if (existing && existing.sha256 !== manifest.sha256)
      throw Error("Ya existe una copia distinta con ese identificador.");
    if (!existing) {
      await rename(path, this.store.archive(manifest.id));
      this.store.saveRecord({
        ...manifest,
        verifiedAt: new Date().toISOString(),
        actorName: job.actorName,
      });
    }
    job.backupId = manifest.id;
    this.store.saveJob(job);
    await this.sourceAudit(job, "importar", {
      backupId: manifest.id,
      bytes: manifest.bytes,
    });
  }
  private async retention() {
    const keep = this.store.settings().keep;
    const used = new Set(
      this.store
        .jobs()
        .filter(
          (j) =>
            j.kind === "prepare" &&
            ["queued", "running", "success"].includes(j.state),
        )
        .map((j) => j.backupId),
    );
    const automatic = this.store
      .records()
      .filter((r) => r.origin === "automatic");
    for (const r of automatic.slice(keep)) {
      if (used.has(r.id)) continue;
      try {
        await unlink(this.store.archive(r.id));
        await unlink(this.store.file("copies", r.id + ".json"));
      } catch {
        /* Mantener el registro si el archivo sigue abierto; reintentar otro día. */
      }
    }
  }
}
