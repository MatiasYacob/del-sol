// #==========# PRUEBAS PREPARADAS PARA CI; NO REQUIEREN UNA BASE REAL #==========#
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve, relative } from "node:path";
import { randomUUID, createHash } from "node:crypto";
import { gzipSync } from "node:zlib";
import { BackupStore, backupId } from "../dist/backups/backup.store.js";
import { pack, unpack, byteLimit } from "../dist/backups/backup.native.js";
import { BackupsService } from "../dist/backups/backups.service.js";
import { pipeline } from "node:stream/promises";
import { Readable, Writable } from "node:stream";
async function temporary(run) {
  const root = await mkdtemp(join(tmpdir(), "del-sol-backup-rules-"));
  try {
    const store = new BackupStore({
      DB_NAME: "del_sol_unit",
      BACKUP_DIRECTORY: root,
    });
    store.init();
    await run(store);
  } finally {
    const p = resolve(root);
    if (!relative(resolve(tmpdir()), p).startsWith("del-sol-backup-rules-"))
      throw Error("Limpieza fuera del directorio previsto");
    await rm(p, { recursive: true, force: true });
  }
}
test("backups: firmas, destinos permitidos, drenaje y exclusión mutua", async () =>
  temporary(async (store) => {
    assert.throws(() => backupId("../../.env"));
    const one = randomUUID(),
      two = randomUUID();
    store.acquire(one);
    assert.throws(() => store.acquire(two), /Ya hay/);
    store.release(one);
    const marker = store.enter("/api/ventas");
    store.setMaintenance(one);
    assert.throws(
      () => store.enter("/api/backups/configuracion"),
      /mantenimiento/,
    );
    assert.throws(() => store.enter("/api/auth/login"), /mantenimiento/);
    store.enter("/api/health")();
    store.enter("/api/backups/trabajos/" + one)();
    marker();
    await store.drain();
    store.clearMaintenance(one);
    store.writeSigned(store.file("active.json"), {
      database: "otra_base",
      previous: store.base,
      jobId: one,
      activatedAt: new Date().toISOString(),
    });
    assert.throws(() => store.active(), /Destino/);
    store.writeSigned(store.file("active.json"), {
      database: store.base,
      previous: store.base,
      jobId: one,
      activatedAt: new Date().toISOString(),
    });
    const altered = JSON.parse(
      await readFile(store.file("active.json"), "utf8"),
    );
    altered.data.database = "mysql";
    await writeFile(store.file("active.json"), JSON.stringify(altered));
    assert.throws(() => store.active(), /integridad/);
  }));
test("backups: archivo completo, alteraciones, clave distinta y límite de carga", async () =>
  temporary(async (store) => {
    const payload = gzipSync("SQL de prueba sin ejecutar"),
      file = store.file("work", "payload.gz");
    await writeFile(file, payload);
    const m = {
      format: 1,
      id: randomUUID(),
      createdAt: new Date().toISOString(),
      schemaVersion: "014",
      schemaHash: "1".repeat(64),
      tables: Array.from({ length: 44 }, (_, i) => "tabla" + i),
      sha256: createHash("sha256").update(payload).digest("hex"),
      bytes: payload.length,
      origin: "manual",
    };
    await pack(store, m, file);
    assert.equal(
      (await unpack(store, store.archive(m.id))).manifest.sha256,
      m.sha256,
    );
    const changed = await readFile(store.archive(m.id));
    changed[changed.length - 1] ^= 1;
    await writeFile(store.file("work", "changed.dsbackup"), changed);
    await assert.rejects(
      unpack(store, store.file("work", "changed.dsbackup")),
      /modificada/,
    );
    const other = new BackupStore({
      DB_NAME: "del_sol_other",
      BACKUP_DIRECTORY: store.file("other"),
    });
    other.init();
    await assert.rejects(unpack(other, store.archive(m.id)), /firma/);
    await assert.rejects(
      pipeline(
        Readable.from([Buffer.alloc(8)]),
        byteLimit(4),
        new Writable({
          write(_c, _e, done) {
            done();
          },
        }),
      ),
      /límite/,
    );
  }));
test("backups: reintento conserva la identidad original aunque la tarea agregue su resultado", async () =>
  temporary(async (store) => {
    const config = {
      get: (name) => (name === "DB_NAME" ? store.base : undefined),
    };
    const service = new BackupsService({}, { store }, config);
    service.spawn = (job) => job;
    const fields = {
      actorId: "1",
      actorName: "Administrador ficticio",
      requestId: randomUUID(),
      note: "Copia de prueba",
    };
    const job = service.queue("backup", fields);
    job.state = "success";
    job.backupId = randomUUID();
    store.saveJob(job);
    store.release(job.id);
    assert.equal(service.queue("backup", fields).id, job.id);
    assert.throws(
      () => service.queue("backup", { ...fields, note: "Otro motivo" }),
      /otra tarea/,
    );
  }));
