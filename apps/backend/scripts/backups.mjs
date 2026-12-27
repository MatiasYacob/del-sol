// #==========# RECUPERACIÓN LOCAL AUNQUE NO FUNCIONE EL LOGIN DE LA BASE #==========#
import { loadEnvFile } from "node:process";
import { randomUUID } from "node:crypto";
import { copyFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  BackupRunner,
  safeBackupError,
} from "../dist/backups/backup.runner.js";
import { BackupStore, backupId, alive } from "../dist/backups/backup.store.js";
try {
  try {
    loadEnvFile(fileURLToPath(new URL("../.env", import.meta.url)));
  } catch (e) {
    if (e.code !== "ENOENT") throw e;
  }
  const [command, value, ...flags] = process.argv.slice(2);
  const store = new BackupStore();
  store.init();
  if (command === "estado") {
    console.log(
      JSON.stringify(
        {
          active: store.active(),
          maintenance: store.maintenance(),
          copies: store
            .records()
            .map((r) => ({ id: r.id, date: r.createdAt, origin: r.origin })),
          jobs: store
            .jobs()
            .slice(0, 10)
            .map((j) => ({
              id: j.id,
              kind: j.kind,
              state: j.state,
              stage: j.stage,
            })),
        },
        null,
        2,
      ),
    );
  } else if (command === "desbloquear") {
    if (value !== "CONFIRMAR")
      throw Error("La recuperación interrumpida requiere escribir CONFIRMAR.");
    const maintenance = store.maintenance();
    if (maintenance && alive(maintenance.pid))
      throw Error(
        "La recuperación todavía está en ejecución. No se desbloqueó.",
      );
    if (maintenance) {
      const job = store.job(maintenance.jobId);
      if (job) {
        job.state =
          store.active()?.jobId === job.id ? "success" : "interrupted";
        job.stage = "Revisada y desbloqueada desde el asistente local";
        store.saveJob(job);
      }
      store.clearMaintenance(maintenance.jobId);
      store.release(maintenance.jobId);
    }
    console.log(
      "Mantenimiento interrumpido revisado; no se modificaron las tablas.",
    );
  } else {
    const kind = {
      crear: "backup",
      preparar: "prepare",
      activar: "activate",
      importar: "import",
    }[command];
    if (!kind)
      throw Error(
        "Usá estado, crear, importar archivo, preparar ID, activar ID RESTAURAR o desbloquear CONFIRMAR.",
      );
    if (kind === "activate" && !flags.includes("RESTAURAR"))
      throw Error(
        "La activación requiere escribir RESTAURAR después del ID de preparación.",
      );
    const id = randomUUID(),
      now = new Date().toISOString();
    const job = {
      id,
      kind,
      state: "queued",
      stage: "Pendiente de inicio",
      createdAt: now,
      updatedAt: now,
      actorId: null,
      actorName: "Recuperación local",
      requestId: randomUUID(),
      note: flags.includes("--origen-inaccesible")
        ? "RECUPERAR_ORIGEN_INACCESIBLE"
        : "Operación del asistente local",
    };
    if (kind === "prepare") job.backupId = backupId(value);
    if (kind === "activate") job.preparedId = backupId(value);
    store.acquire(id);
    try {
      if (kind === "import") {
        job.inputFile = id + ".upload";
        await copyFile(resolve(value), store.file("work", job.inputFile));
      }
      store.saveJob(job);
      const result = await new BackupRunner().run(id);
      console.log(
        JSON.stringify(
          {
            id: result.id,
            state: result.state,
            stage: result.stage,
            backupId: result.backupId,
            error: result.error,
          },
          null,
          2,
        ),
      );
      if (result.state !== "success") process.exitCode = 1;
    } catch (e) {
      store.release(id);
      throw e;
    }
  }
} catch (e) {
  console.error(safeBackupError(e));
  process.exitCode = 1;
}
