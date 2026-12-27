// #==========# AUTORIZACIÓN, COLA PERSISTENTE Y PROGRAMACIÓN SIN TABLAS NUEVAS #==========#
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  type OnModuleInit,
  type OnApplicationShutdown,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { fork } from "node:child_process";
import { randomUUID } from "node:crypto";
import { createWriteStream, existsSync, unlinkSync } from "node:fs";
import { pipeline } from "node:stream/promises";
import type { Readable } from "node:stream";
import * as argon2 from "argon2";
import type { RowDataPacket } from "mysql2/promise";
import { DatabaseService } from "../database/database.service.js";
import { BackupRuntime, backupEnvironment } from "./backup.runtime.js";
import {
  type BackupJob,
  backupId,
  alive,
  type BackupSettings,
} from "./backup.store.js";
import {
  MAX_BACKUP_BYTES,
  byteLimit,
  nativePath,
  unpack,
} from "./backup.native.js";
import { safeBackupError } from "./backup.runner.js";
import { objectBody, text } from "../administration/validation.js";
import type { AuthSession } from "../auth/auth.service.js";

const publicJob = (j: BackupJob) => ({
  id: j.id,
  kind: j.kind,
  state: j.state,
  stage: j.stage,
  createdAt: j.createdAt,
  updatedAt: j.updatedAt,
  actorName: j.actorName,
  backupId: j.backupId,
  preparedId: j.preparedId,
  safetyId: j.safetyId,
  note: j.note,
  error: j.error,
  consumedAt: j.consumedAt,
});
@Injectable()
export class BackupsService implements OnModuleInit, OnApplicationShutdown {
  private timer?: ReturnType<typeof setInterval>;
  readonly env: Record<string, string | undefined>;
  constructor(
    private readonly db: DatabaseService,
    private readonly runtime: BackupRuntime,
    config: ConfigService,
  ) {
    this.env = backupEnvironment(config);
  }
  private get store() {
    return this.runtime.store;
  }
  onModuleInit() {
    this.store.init();
    const lock = this.store.read<{ id: string; pid: number }>(
      this.store.file("job.lock"),
    );
    for (const job of this.store.jobs()) {
      const owner = job.pid ?? (lock?.id === job.id ? lock.pid : undefined);
      const abandoned = owner
        ? !alive(owner)
        : Date.now() - Date.parse(job.createdAt) > 120000;
      if (abandoned && ["queued", "running"].includes(job.state)) {
        job.state = "interrupted";
        job.stage = "El proceso se interrumpió; revisar antes de reintentar";
        this.store.saveJob(job);
        this.store.release(job.id);
      }
    }
    this.timer = setInterval(() => {
      try {
        this.schedule();
      } catch {}
    }, 60000);
    this.timer.unref();
    // Una copia omitida porque el servidor estaba apagado se intenta al arrancar, una vez por día.
    try {
      this.schedule();
    } catch {}
  }
  onApplicationShutdown() {
    if (this.timer) clearInterval(this.timer);
  }
  async admin(session: AuthSession, password?: unknown) {
    const [rows] = await this.db.pool.execute<RowDataPacket[]>(
      "SELECT u.Nombre,u.Contraseña FROM Usuario u JOIN usuario_seguridad s ON s.usuario_id=u.Id JOIN Rol r ON r.Id=u.Id_Rol WHERE u.Id=? AND s.activo=1 AND r.Descripción='Administrador del sistema'",
      [session.user.id],
    );
    if (!rows[0] || rows[0].Nombre !== session.user.username)
      throw new ForbiddenException(
        "Solo el Administrador del Sistema puede gestionar copias.",
      );
    if (
      password !== undefined &&
      (typeof password !== "string" ||
        password.length > 256 ||
        !(await argon2.verify(rows[0].Contraseña, password).catch(() => false)))
    )
      throw new ForbiddenException("No se pudo confirmar tu contraseña.");
  }
  overview(page: number) {
    const records = this.store.records();
    const active = this.store.active();
    const dumpReady = Boolean(nativePath("dump", this.env));
    const restoreReady = Boolean(
      nativePath("client", this.env) &&
        this.env.RESTORE_DB_USER &&
        this.env.RESTORE_DB_PASSWORD !== undefined,
    );
    return {
      items: records.slice((page - 1) * 10, page * 10),
      total: records.length,
      page,
      pageSize: 10,
      jobs: this.store.jobs().slice(0, 30).map(publicJob),
      settings: this.store.settings(),
      readiness: { backup: dumpReady, restore: restoreReady },
      recovered: active
        ? { activatedAt: active.activatedAt, jobId: active.jobId }
        : null,
      maintenance: Boolean(this.store.maintenance()),
    };
  }
  job(id: string) {
    const job = this.store.job(this.id(id));
    if (!job) throw new BadRequestException("No se encontró la tarea.");
    return publicJob(job);
  }
  private id(id: unknown) {
    try {
      return backupId(id);
    } catch {
      throw new BadRequestException("Identificador de copia o tarea inválido.");
    }
  }
  private actor(session: AuthSession) {
    return { actorId: session.user.id, actorName: session.user.username };
  }
  private spawn(job: BackupJob) {
    const env = {
      ...process.env,
      ...Object.fromEntries(
        Object.entries(this.env).filter(([, v]) => v !== undefined),
      ),
      BACKUP_DIRECTORY: this.store.root,
    };
    try {
      const child = fork(
        new URL("./backup.worker.js", import.meta.url),
        [job.id],
        { env, stdio: "ignore", windowsHide: true },
      );
      child.once("error", () => {
        job.state = "failed";
        job.error = "No se pudo iniciar el proceso de copias.";
        job.stage = "Tarea no iniciada";
        this.store.saveJob(job);
        this.store.release(job.id);
      });
      child.once("exit", () => {
        const latest = this.store.job(job.id);
        if (latest && ["queued", "running"].includes(latest.state)) {
          latest.state = "interrupted";
          latest.stage =
            "El proceso se interrumpió; revisar antes de reintentar";
          latest.error =
            "No se completó la tarea. Si quedó mantenimiento activo, revisalo con el asistente local.";
          this.store.saveJob(latest);
          this.store.release(latest.id);
        }
      });
      child.unref();
    } catch {
      this.store.release(job.id);
      throw new ConflictException("No se pudo iniciar la tarea.");
    }
    return publicJob(job);
  }
  private queue(
    kind: BackupJob["kind"],
    fields: Pick<BackupJob, "actorId" | "actorName" | "requestId" | "note"> &
      Partial<Pick<BackupJob, "backupId" | "preparedId" | "inputFile">>,
    lockedId?: string,
  ) {
    const identity = (j: Partial<BackupJob>) =>
      JSON.stringify([j.kind, j.actorId, j.note, j.backupId, j.preparedId]);
    const existing = this.store
      .jobs()
      .find(
        (j) => j.actorId === fields.actorId && j.requestId === fields.requestId,
      );
    if (existing) {
      if (existing.inputKey !== identity({ kind, ...fields }))
        throw new ConflictException("Ese intento ya corresponde a otra tarea.");
      return publicJob(existing);
    }
    const job: BackupJob = {
      id: lockedId ?? randomUUID(),
      kind,
      ...fields,
      inputKey: identity({ kind, ...fields }),
      state: "queued",
      stage: "Pendiente de inicio",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    try {
      if (!lockedId) this.store.acquire(job.id);
      this.store.saveJob(job);
    } catch (e) {
      throw new ConflictException(safeBackupError(e));
    }
    return this.spawn(job);
  }
  async create(session: AuthSession, body: unknown) {
    await this.admin(session);
    const b = objectBody(body, ["note", "requestId"]);
    if (!nativePath("dump", this.env))
      throw new ConflictException("Falta instalar o configurar mysqldump.");
    return this.queue("backup", {
      ...this.actor(session),
      requestId: this.id(b.requestId),
      note: text(b.note, "Motivo", 250),
    });
  }
  async prepare(session: AuthSession, id: string, body: unknown) {
    await this.admin(session);
    const b = objectBody(body, ["requestId"]);
    if (!this.overview(1).readiness.restore)
      throw new ConflictException(
        "Falta configurar la cuenta y la herramienta de recuperación.",
      );
    const record = this.store.record(this.id(id));
    if (!record) throw new BadRequestException("No se encontró la copia.");
    return this.queue("prepare", {
      ...this.actor(session),
      requestId: this.id(b.requestId),
      note: "Preparación de copia independiente",
      backupId: record.id,
    });
  }
  async activate(session: AuthSession, id: string, body: unknown) {
    const b = objectBody(body, [
      "requestId",
      "note",
      "confirmation",
      "password",
    ]);
    if (
      b.confirmation !== "RESTAURAR" ||
      typeof b.password !== "string" ||
      !b.password
    )
      throw new BadRequestException(
        "Escribí RESTAURAR e ingresá tu contraseña para confirmar.",
      );
    await this.admin(session, b.password);
    const prepared = this.store.job(this.id(id));
    if (
      !prepared ||
      prepared.kind !== "prepare" ||
      prepared.state !== "success" ||
      !prepared.candidate ||
      prepared.consumedAt
    )
      throw new ConflictException(
        "Primero prepará y verificá una copia que todavía no haya sido activada.",
      );
    return this.queue("activate", {
      ...this.actor(session),
      requestId: this.id(b.requestId),
      note: text(b.note, "Motivo", 250),
      preparedId: prepared.id,
    });
  }
  async settings(session: AuthSession, body: unknown) {
    await this.admin(session);
    const b = objectBody(body, ["enabled", "hour", "keep", "expectedVersion"]);
    if (
      typeof b.enabled !== "boolean" ||
      typeof b.hour !== "string" ||
      !/^([01]\d|2[0-3]):[0-5]\d$/.test(b.hour) ||
      !Number.isInteger(b.keep) ||
      Number(b.keep) < 1 ||
      Number(b.keep) > 90 ||
      !Number.isInteger(b.expectedVersion)
    )
      throw new BadRequestException(
        "Indicá horario válido, retención entre 1 y 90 y versión.",
      );
    if (b.enabled && !nativePath("dump", this.env))
      throw new ConflictException(
        "Falta configurar mysqldump para programar copias.",
      );
    const lock = randomUUID();
    try {
      this.store.acquire(lock);
    } catch (e) {
      throw new ConflictException(safeBackupError(e));
    }
    try {
      const before = this.store.settings();
      if (before.version !== b.expectedVersion)
        throw new ConflictException(
          "La configuración cambió. Volvé a consultarla.",
        );
      const after: BackupSettings = {
        ...before,
        enabled: b.enabled,
        hour: b.hour,
        keep: Number(b.keep),
        version: before.version + 1,
      };
      this.store.saveSettings(after);
      try {
        await this.db.pool.execute(
          "INSERT INTO auditoria_eventos(fecha_ms,actor_id,actor_nombre,modulo,accion,registro_id,detalle) VALUES (?,?,?,'backups','editar',0,?)",
          [
            Date.now(),
            Number(session.user.id),
            session.user.username,
            JSON.stringify({ before, after }),
          ],
        );
      } catch (e) {
        this.store.saveSettings(before);
        throw e;
      }
      return after;
    } finally {
      this.store.release(lock);
    }
  }
  async download(session: AuthSession, id: string) {
    await this.admin(session);
    id = this.id(id);
    if (!this.store.record(id))
      throw new BadRequestException("No se encontró la copia.");
    await unpack(this.store, this.store.archive(id)).catch((e) => {
      throw new BadRequestException(safeBackupError(e));
    });
    await this.db.pool.execute(
      "INSERT INTO auditoria_eventos(fecha_ms,actor_id,actor_nombre,modulo,accion,registro_id,detalle) VALUES (?,?,?,'backups','descargar',0,?)",
      [
        Date.now(),
        Number(session.user.id),
        session.user.username,
        JSON.stringify({ before: null, after: { backupId: id } }),
      ],
    );
    return {
      path: this.store.archive(id),
      bytes: this.store.diskSize(id),
      name: `del-sol-${id}.dsbackup`,
    };
  }
  async upload(session: AuthSession, stream: Readable) {
    await this.admin(session);
    const id = randomUUID(),
      inputFile = id + ".upload";
    try {
      this.store.acquire(id);
    } catch (e) {
      throw new ConflictException(safeBackupError(e));
    }
    try {
      await pipeline(
        stream,
        byteLimit(MAX_BACKUP_BYTES + 65536),
        createWriteStream(this.store.file("work", inputFile), {
          flags: "wx",
          mode: 0o600,
        }),
      );
      return this.queue(
        "import",
        {
          ...this.actor(session),
          requestId: id,
          note: "Importación de archivo firmado",
          inputFile,
        },
        id,
      );
    } catch (e) {
      this.store.release(id);
      try {
        unlinkSync(this.store.file("work", inputFile));
      } catch {}
      throw new BadRequestException(safeBackupError(e));
    }
  }
  private schedule() {
    const current = this.store.settings();
    if (!current.enabled || this.store.maintenance()) return;
    const date = new Date(Date.now() - 3 * 3600000).toISOString();
    const day = date.slice(0, 10),
      hour = date.slice(11, 16);
    if (day === current.lastAttemptDay || hour < current.hour) return;
    const id = randomUUID();
    try {
      this.store.acquire(id);
    } catch {
      return;
    }
    try {
      const settings = this.store.settings();
      if (settings.lastAttemptDay === day || !settings.enabled) {
        this.store.release(id);
        return;
      }
      this.store.saveSettings({ ...settings, lastAttemptDay: day });
      this.queue(
        "backup",
        {
          actorId: null,
          actorName: "Programación automática",
          requestId: randomUUID(),
          note: "Copia diaria programada",
        },
        id,
      );
    } catch (e) {
      this.store.release(id);
      throw e;
    }
  }
}
