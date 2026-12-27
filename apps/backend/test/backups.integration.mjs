// #==========# SOLO CI: RESTAURACIÓN REAL EN UNA FAMILIA DE BASES DESECHABLES #==========#
import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { join, resolve, relative } from "node:path";
import { tmpdir } from "node:os";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import * as argon2 from "argon2";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "../dist/app.module.js";
import { DatabaseService } from "../dist/database/database.service.js";
import { BackupRuntime } from "../dist/backups/backup.runtime.js";
import { BackupsService } from "../dist/backups/backups.service.js";
import { AuthService } from "../dist/auth/auth.service.js";
import { dbConnection } from "../dist/backups/backup.native.js";
import "./test-env.mjs";
if (
  process.env.GITHUB_ACTIONS !== "true" ||
  process.env.DB_NAME !== "del_sol_backup_ci"
)
  throw Error("Esta prueba solo admite la base temporal de backups de GitHub.");
test(
  "backups: permisos, copia completa, preparación sin efectos, mantenimiento, sesiones y recuperación local",
  { timeout: 240000 },
  async () => {
    const directory = await mkdtemp(
      join(process.env.RUNNER_TEMP || tmpdir(), "del-sol-backup-ci-"),
    );
    process.env.BACKUP_DIRECTORY = directory;
    for (const name of [
      "BACKUP_DB_USER",
      "BACKUP_DB_PASSWORD",
      "RESTORE_DB_USER",
      "RESTORE_DB_PASSWORD",
    ])
      process.env[name] = process.env["CI_" + name];
    const app = await NestFactory.create(AppModule, { logger: false });
    app.setGlobalPrefix("api");
    await app.listen(0, "127.0.0.1");
    const db = app.get(DatabaseService),
      service = app.get(BackupsService),
      store = app.get(BackupRuntime).store;
    const env = { ...process.env },
      source = await dbConnection(
        { ...env, BACKUP_DB_USER: undefined, BACKUP_DB_PASSWORD: undefined },
        env.DB_NAME,
      );
    const prefix = "backup_ci_" + randomBytes(4).toString("hex"),
      password = randomBytes(20).toString("hex");
    let release;
    const wait = async (id) => {
      const until = Date.now() + 60000;
      while (Date.now() < until) {
        const job = store.job(id);
        if (job && !["queued", "running"].includes(job.state)) {
          assert.equal(job.state, "success", job.error || job.stage);
          return job;
        }
        await new Promise((r) => setTimeout(r, 100));
      }
      throw Error("La tarea no terminó dentro del tiempo previsto");
    };
    try {
      const [roles] = await source.query(
        "SELECT Id,Descripción AS name FROM Rol",
      );
      const [a] = await source.execute(
        "INSERT INTO Usuario(Nombre,`Contraseña`,Id_Rol) VALUES (?,?,?)",
        [
          prefix,
          await argon2.hash(password),
          roles.find((r) => r.name === "Administrador del sistema").Id,
        ],
      );
      await source.execute(
        "INSERT INTO usuario_seguridad(usuario_id) VALUES (?)",
        [a.insertId],
      );
      const [s] = await source.execute(
        "INSERT INTO Usuario(Nombre,`Contraseña`,Id_Rol) VALUES (?,?,?)",
        [
          prefix + "_sales",
          await argon2.hash(password),
          roles.find((r) => r.name === "Administrativo de ventas").Id,
        ],
      );
      await source.execute(
        "INSERT INTO usuario_seguridad(usuario_id) VALUES (?)",
        [s.insertId],
      );
      const [b] = await source.execute(
        "INSERT INTO Marca(`Descripción`) VALUES (?)",
        [prefix],
      );
      const [p] = await source.execute(
        "INSERT INTO Produto(`Código`,Nombre,Id_Marca,Precio_Minorista,Precio_Mayorista) VALUES (?,?,?,?,?)",
        [prefix, prefix, b.insertId, "99999999999999999999.99", "10.25"],
      );
      await source.execute(
        "INSERT INTO producto_estado(producto_id) VALUES (?)",
        [p.insertId],
      );
      await source.execute(
        "INSERT INTO Stock_Producto(Id_Producto,Stock,Stock_Minimo,Local) VALUES (?,3,1,1)",
        [p.insertId],
      );
      const auth = app.get(AuthService),
        token = await auth.login(prefix, password),
        session = await auth.findSession(token);
      const salesToken = await auth.login(prefix + "_sales", password);
      const origin = process.env.FRONTEND_ORIGIN,
        url = await app.getUrl();
      const request = (
        path,
        body,
        cookie = token,
        method = body === undefined ? "GET" : "POST",
      ) =>
        fetch(url + "/api" + path, {
          method,
          headers: {
            Cookie: "del_sol_session=" + cookie,
            Origin: origin,
            "X-CSRF-Token": session.csrfToken,
            "Content-Type": "application/json",
          },
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        });
      assert.equal((await request("/backups", undefined, "")).status, 401);
      assert.equal(
        (await request("/backups", undefined, salesToken)).status,
        403,
      );
      const requestId = randomUUID();
      let response = await request("/backups", {
        note: "Respaldo CI",
        requestId,
      });
      assert.equal(response.status, 201);
      const started = await response.json(),
        saved = await wait(started.id);
      const replay = await (
        await request("/backups", { note: "Respaldo CI", requestId })
      ).json();
      assert.equal(replay.id, saved.id);
      response = await request(`/backups/${saved.backupId}/descargar`);
      assert.equal(response.status, 200);
      assert.match(response.headers.get("content-disposition"), /\.dsbackup/);
      const archive = Buffer.from(await response.arrayBuffer());
      assert.equal(
        archive.subarray(0, Buffer.byteLength("DELSOL-BACKUP-1\n")).toString(),
        "DELSOL-BACKUP-1\n",
      );
      await source.execute(
        "UPDATE Stock_Producto SET Stock=11 WHERE Id_Producto=?",
        [p.insertId],
      );
      const preparation = await (
        await request(`/backups/${saved.backupId}/preparar`, {
          requestId: randomUUID(),
        })
      ).json();
      const prepared = await wait(preparation.id);
      assert.notEqual(prepared.candidate, env.DB_NAME);
      let [[stock]] = await source.execute(
        "SELECT Stock FROM Stock_Producto WHERE Id_Producto=?",
        [p.insertId],
      );
      assert.equal(stock.Stock, 11);
      const recovered = await dbConnection(env, prepared.candidate, true);
      try {
        const [[row]] = await recovered.execute(
          "SELECT Precio_Minorista FROM Produto WHERE Id=?",
          [p.insertId],
        );
        assert.equal(row.Precio_Minorista, "99999999999999999999.99");
      } finally {
        await recovered.end();
      }
      assert.equal(
        (
          await request(`/backups/recuperaciones/${prepared.id}/activar`, {
            requestId: randomUUID(),
            note: "Prueba",
            confirmation: "RESTAURAR",
            password: "incorrecta",
          })
        ).status,
        403,
      );
      release = store.enter("/api/ventas");
      const activation = await (
        await request(`/backups/recuperaciones/${prepared.id}/activar`, {
          requestId: randomUUID(),
          note: "Activación CI",
          confirmation: "RESTAURAR",
          password,
        })
      ).json();
      for (let i = 0; i < 100 && !store.maintenance(); i++)
        await new Promise((r) => setTimeout(r, 50));
      assert.ok(store.maintenance());
      assert.equal((await request("/productos")).status, 503);
      assert.equal(
        (await request("/backups/configuracion", {}, token, "PATCH")).status,
        503,
      );
      [[stock]] = await source.execute(
        "SELECT Stock FROM Stock_Producto WHERE Id_Producto=?",
        [p.insertId],
      );
      assert.equal(stock.Stock, 11);
      release();
      release = undefined;
      const activated = await wait(activation.id);
      assert.equal(
        store.maintenance(),
        null,
        "Una restauración completada debe haber salido de mantenimiento",
      );
      assert.ok(activated.safetyId);
      assert.equal(store.active().database, prepared.candidate);
      assert.equal((await request("/auth/me")).status, 401);
      const [[newStock]] = await db.pool.execute(
        "SELECT Stock FROM Stock_Producto WHERE Id_Producto=?",
        [p.insertId],
      );
      assert.equal(newStock.Stock, 3);
      const [[sessions]] = await db.pool.query(
        "SELECT COUNT(*) AS n FROM sesiones",
      );
      assert.equal(sessions.n, 0);
      [[stock]] = await source.execute(
        "SELECT Stock FROM Stock_Producto WHERE Id_Producto=?",
        [p.insertId],
      );
      assert.equal(stock.Stock, 11);
      const fresh = await auth.findSession(await auth.login(prefix, password));
      const followUp = await wait(
        (
          await service.create(fresh, {
            note: "Copia de base recuperada",
            requestId: randomUUID(),
          })
        ).id,
      );
      assert.ok(followUp.backupId);
      // Recuperar sin login: la cuenta de la base activa se deshabilita, no la copia.
      await db.pool.execute(
        "UPDATE usuario_seguridad SET activo=0 WHERE usuario_id=?",
        [a.insertId],
      );
      const script = new URL("../scripts/backups.mjs", import.meta.url);
      const cli = async (args) =>
        JSON.parse(
          (
            await promisify(execFile)(
              process.execPath,
              [script.pathname, ...args],
              { env, timeout: 60000 },
            )
          ).stdout,
        );
      const offlinePrepare = await cli(["preparar", followUp.backupId]);
      assert.equal(offlinePrepare.state, "success");
      const offlineActivation = await cli([
        "activar",
        offlinePrepare.id,
        "RESTAURAR",
      ]);
      assert.equal(offlineActivation.state, "success");
      const [[restoredAdmin]] = await db.pool.execute(
        "SELECT activo FROM usuario_seguridad WHERE usuario_id=?",
        [a.insertId],
      );
      assert.equal(restoredAdmin.activo, 1);
      const audit = await db.pool.query(
        "SELECT detalle FROM auditoria_eventos WHERE modulo='backups'",
      );
      assert.ok(!JSON.stringify(audit[0]).includes(password));
    } finally {
      release?.();
      await source.end();
      await app.close();
      const cleanup = await dbConnection(env, undefined, true);
      try {
        const [names] = await cleanup.query(
          "SELECT SCHEMA_NAME AS name FROM information_schema.SCHEMATA",
        );
        for (const row of names)
          if (row.name !== store.base && store.allowedDatabase(row.name))
            await cleanup.query("DROP DATABASE `" + row.name + "`");
      } finally {
        await cleanup.end();
      }
      const root = resolve(process.env.RUNNER_TEMP || tmpdir());
      if (!relative(root, resolve(directory)).startsWith("del-sol-backup-ci-"))
        throw Error("Limpieza fuera del directorio previsto");
      await rm(directory, { recursive: true, force: true });
    }
  },
);
