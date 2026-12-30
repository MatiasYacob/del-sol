// #==========# CUENTAS AISLADAS; NO EJECUTAR EN LA BASE DE PRODUCCIÓN #==========#
import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import mysql from "mysql2/promise";
import * as argon2 from "argon2";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "../dist/app.module.js";
import { AuthService } from "../dist/auth/auth.service.js";
import { ChangePasswordService } from "../dist/auth/change-password.service.js";
import { DatabaseService } from "../dist/database/database.service.js";
import { mysqlSecurity } from "../scripts/mysql-security.mjs";
import "./test-env.mjs";

test(
  "contraseña propia: tres roles, CSRF, revocación, concurrencia y rollback de auditoría",
  { timeout: 60000 },
  async () => {
    const db = await mysql.createConnection({
      ...mysqlSecurity(),
      host: process.env.DB_HOST,
      port: Number(process.env.DB_PORT || 3306),
      user: process.env.DB_USER,
      password: process.env.DB_PASSWORD,
      database: process.env.DB_NAME,
    });
    const prefix = "pwd_" + randomBytes(5).toString("hex"),
      password = randomBytes(20).toString("hex"),
      next = randomBytes(20).toString("hex");
    const users = [],
      employees = [];
    let app;
    try {
      const [roles] = await db.query(
        "SELECT Id,`Descripción` AS description FROM Rol ORDER BY Id",
      );
      const hash = await argon2.hash(password, { type: argon2.argon2id });
      for (let i = 0; i < roles.length; i++) {
        const [employee] = await db.execute(
          "INSERT INTO Empleado(Nombre,Apellido) VALUES (?,?)",
          [prefix, String(i)],
        );
        employees.push(employee.insertId);
        const [user] = await db.execute(
          "INSERT INTO Usuario(Nombre,`Contraseña`,Id_empleado,Id_Rol) VALUES (?,?,?,?)",
          [prefix + i, hash, employee.insertId, roles[i].Id],
        );
        users.push({ id: user.insertId, username: prefix + i });
        await db.execute(
          "INSERT INTO usuario_seguridad(usuario_id) VALUES (?)",
          [user.insertId],
        );
      }
      assert.equal(users.length, 3);
      app = await NestFactory.create(AppModule, { logger: false });
      app.setGlobalPrefix("api");
      await app.listen(0, "127.0.0.1");
      const base = (await app.getUrl()) + "/api",
        auth = app.get(AuthService),
        service = app.get(ChangePasswordService),
        database = app.get(DatabaseService);
      async function session(user, pwd = password) {
        const token = await auth.login(user.username, pwd),
          data = await auth.findSession(token);
        return {
          data,
          headers: {
            Cookie: `del_sol_session=${token}`,
            Origin: process.env.FRONTEND_ORIGIN,
            "X-CSRF-Token": data.csrfToken,
            "Content-Type": "application/json",
          },
        };
      }
      const sessions = await Promise.all(users.map((u) => session(u)));
      const other = await session(users[0]);
      const input = {
        currentPassword: password,
        password: next,
        confirmation: next,
      };
      const before = async (id) => {
        const [u] = await db.execute(
          "SELECT `Contraseña` AS hash FROM Usuario WHERE Id=?",
          [id],
        );
        const [s] = await db.execute(
          "SELECT COUNT(*) AS n FROM sesiones WHERE usuario_id=?",
          [id],
        );
        const [e] = await db.execute(
          "SELECT COUNT(*) AS n FROM auditoria_eventos WHERE actor_id=? AND accion='cambiar_password'",
          [id],
        );
        return {
          hash: u[0].hash,
          sessions: Number(s[0].n),
          events: Number(e[0].n),
        };
      };
      const original = await before(users[0].id);
      // El fallo de auditoría debe revertir tanto el hash como el borrado de sesiones.
      const failing = new ChangePasswordService({
        pool: {
          execute: database.pool.execute.bind(database.pool),
          getConnection: async () => {
            const c = await database.pool.getConnection();
            return {
              beginTransaction: c.beginTransaction.bind(c),
              commit: c.commit.bind(c),
              rollback: c.rollback.bind(c),
              release: c.release.bind(c),
              execute: (sql, values) => {
                if (sql.includes("INSERT INTO auditoria_eventos"))
                  throw new Error("auditoría de prueba no disponible");
                return c.execute(sql, values);
              },
            };
          },
        },
      });
      await assert.rejects(
        failing.change(sessions[0].data, input),
        /auditoría de prueba/,
      );
      assert.deepEqual(await before(users[0].id), original);
      const call = (headers, body = input) =>
        fetch(base + "/auth/password", {
          method: "POST",
          headers,
          body: JSON.stringify(body),
        });
      assert.equal(
        (await call({ "Content-Type": "application/json" })).status,
        401,
      );
      assert.equal(
        (await call({ ...sessions[0].headers, "X-CSRF-Token": "incorrecto" }))
          .status,
        403,
      );
      assert.equal(
        (await call(sessions[0].headers, { ...input, userId: users[1].id }))
          .status,
        400,
      );
      const wrong = await call(sessions[0].headers, {
        ...input,
        currentPassword: "incorrecta",
      });
      assert.equal(wrong.status, 400);
      assert.match((await wrong.json()).message, /actual no es correcta/);
      assert.deepEqual(await before(users[0].id), original);
      const response = await call(sessions[0].headers);
      assert.equal(response.status, 200);
      assert.equal(response.headers.get("cache-control"), "no-store");
      assert.match(response.headers.get("set-cookie"), /del_sol_session=;/);
      assert.equal((await call(sessions[0].headers)).status, 429);
      for (const s of [sessions[0], other])
        assert.equal(
          (await fetch(base + "/auth/me", { headers: s.headers })).status,
          401,
        );
      assert.equal((await before(users[0].id)).sessions, 0);
      assert.equal(
        (await fetch(base + "/auth/me", { headers: sessions[1].headers }))
          .status,
        200,
        "No cierra sesiones de otra cuenta",
      );
      await assert.rejects(
        auth.login(users[0].username, password),
        (e) => e.getStatus?.() === 401,
      );
      assert.ok((await session(users[0], next)).data);
      await service.change(sessions[1].data, input);
      const changes = await Promise.allSettled([
        service.change(sessions[2].data, input),
        service.change(sessions[2].data, input),
      ]);
      assert.equal(changes.filter((c) => c.status === "fulfilled").length, 1);
      for (const user of users) {
        const record = await before(user.id);
        assert.equal(record.events, 1);
        assert.notEqual(record.hash, hash);
        assert.ok(await argon2.verify(record.hash, next));
        const [events] = await db.execute(
          "SELECT actor_id,registro_id,detalle FROM auditoria_eventos WHERE actor_id=? AND accion='cambiar_password'",
          [user.id],
        );
        assert.equal(Number(events[0].actor_id), user.id);
        assert.equal(Number(events[0].registro_id), user.id);
        const detail =
          typeof events[0].detalle === "string"
            ? JSON.parse(events[0].detalle)
            : events[0].detalle;
        assert.deepEqual(detail, { before: null, after: null });
        for (const secret of [password, next, hash, record.hash])
          assert.equal(JSON.stringify(events).includes(secret), false);
      }
    } finally {
      await app?.close();
      for (const user of users) {
        await db.execute("DELETE FROM auditoria_eventos WHERE actor_id=?", [
          user.id,
        ]);
        await db.execute("DELETE FROM sesiones WHERE usuario_id=?", [user.id]);
        await db.execute("DELETE FROM usuario_seguridad WHERE usuario_id=?", [
          user.id,
        ]);
        await db.execute("DELETE FROM Usuario WHERE Id=?", [user.id]);
      }
      for (const id of employees)
        await db.execute("DELETE FROM Empleado WHERE Id=?", [id]);
      await db.end();
    }
  },
);
