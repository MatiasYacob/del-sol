import { mysqlSecurity } from "../scripts/mysql-security.mjs";
// #==========# API REAL CON IDENTIDADES TEMPORALES #==========#
import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import mysql from "mysql2/promise";
import * as argon2 from "argon2";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "../dist/app.module.js";
import { AuthService } from "../dist/auth/auth.service.js";
import { DatabaseService } from "../dist/database/database.service.js";
import { setupSwagger } from "../dist/config/swagger.config.js";

import "./test-env.mjs";
test(
  "auditoría: permisos, filtros, detalles, transacciones y secreto excluido",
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
    const prefix = "audit_" + randomBytes(6).toString("hex");
    const password = randomBytes(20).toString("hex"),
      ids = [],
      employees = [];
    let app;
    try {
      const [roles] = await db.query(
        "SELECT Id,`Descripción` AS name FROM Rol",
      );
      const hash = await argon2.hash(password, { type: argon2.argon2id });
      for (const name of [
        "Administrador del sistema",
        "Administrativo de ventas",
        "Administrativo general",
      ]) {
        const [employee] = await db.execute(
          "INSERT INTO Empleado(Nombre,Apellido) VALUES (?,?)",
          [prefix, "Prueba"],
        );
        employees.push(employee.insertId);
        const [user] = await db.execute(
          "INSERT INTO Usuario(Nombre,`Contraseña`,Id_empleado,Id_Rol) VALUES (?,?,?,?)",
          [
            prefix + "_" + ids.length,
            hash,
            employee.insertId,
            roles.find((r) => r.name === name).Id,
          ],
        );
        ids.push(user.insertId);
        await db.execute(
          "INSERT INTO usuario_seguridad(usuario_id) VALUES (?)",
          [user.insertId],
        );
      }
      app = await NestFactory.create(AppModule, { logger: false });
      app.setGlobalPrefix("api");
      setupSwagger(app);
      await app.listen(0, "127.0.0.1");
      const base = (await app.getUrl()) + "/api";
      const auth = app.get(AuthService);
      async function headers(index) {
        const token = await auth.login(prefix + "_" + index, password);
        const session = await auth.findSession(token);
        return {
          Cookie: `del_sol_session=${token}`,
          Origin: process.env.FRONTEND_ORIGIN,
          "X-CSRF-Token": session.csrfToken,
          "Content-Type": "application/json",
        };
      }
      const admin = await headers(0);
      const call = (path, method = "GET", body, h = admin) =>
        fetch(base + path, {
          method,
          headers: h,
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        });
      assert.equal(
        (await call("/auditoria", "GET", undefined, {})).status,
        401,
      );
      for (const index of [1, 2]) {
        const restricted = await headers(index);
        assert.equal(
          (await call("/auditoria", "GET", undefined, restricted)).status,
          403,
        );
        assert.equal(
          (await call("/auditoria/1", "GET", undefined, restricted)).status,
          403,
        );
      }
      const actor = "actorId=" + ids[0];
      for (let i = 0; i < 12; i++) {
        const response = await call("/empleados", "POST", {
          name: prefix,
          surname: "Alta " + i,
        });
        assert.equal(response.status, 201);
        employees.push((await response.json()).id);
      }
      const response = await call("/auditoria?" + actor + "&pageSize=5");
      assert.equal(response.status, 200);
      assert.equal(response.headers.get("cache-control"), "no-store");
      const first = await response.json();
      assert.equal(first.total, 12);
      assert.equal(first.items.length, 5);
      const second = await (
        await call("/auditoria?" + actor + "&pageSize=5&page=2")
      ).json();
      assert.ok(
        !first.items.some((row) =>
          second.items.some((other) => row.id === other.id),
        ),
      );
      const event = first.items[0];
      assert.equal(event.actorName, prefix + "_0");
      assert.equal(event.result, "confirmado");
      const detail = await (await call("/auditoria/" + event.id)).json();
      assert.equal(detail.detail.before, null);
      assert.equal(detail.detail.after.name, prefix);
      assert.equal(
        (await call("/auditoria/" + event.id, "PATCH", {})).status,
        404,
      );
      assert.equal((await call("/auditoria/2147483647")).status, 404);
      assert.equal((await call("/auditoria?from=2026-02-30")).status, 400);
      assert.equal((await call("/auditoria?module=inexistente")).status, 400);
      let filtered = await (
        await call(
          `/auditoria?${actor}&user=${prefix}&module=empleados&action=crear&search=Alta`,
        )
      ).json();
      assert.equal(filtered.total, 12);
      filtered = await (
        await call(
          `/auditoria?${actor}&search=${encodeURIComponent("' OR 1=1 --")}`,
        )
      ).json();
      assert.equal(filtered.total, 0);
      const id = employees.at(-1);
      const changed = await call("/empleados/" + id, "PATCH", {
        name: prefix,
        surname: "Editado",
      });
      assert.equal(changed.status, 200);
      filtered = await (
        await call(`/auditoria?${actor}&action=editar&search=Editado`)
      ).json();
      assert.equal(filtered.total, 1);
      const edited = await (
        await call("/auditoria/" + filtered.items[0].id)
      ).json();
      assert.equal(edited.detail.before.surname, "Alta 11");
      assert.equal(edited.detail.after.surname, "Editado");

      // Si la auditoría falla, el dato de negocio debe revertirse también.
      const pool = app.get(DatabaseService).pool;
      const original = pool.getConnection.bind(pool);
      pool.getConnection = async () => {
        const connection = await original();
        const execute = connection.execute.bind(connection);
        connection.execute = (sql, params) => {
          if (sql.includes("INSERT INTO auditoria_eventos"))
            throw new Error("Fallo simulado de persistencia");
          return execute(sql, params);
        };
        // Restaurar el método antes de devolver la conexión al pool.
        const release = connection.release.bind(connection);
        connection.release = () => {
          connection.execute = execute;
          connection.release = release;
          release();
        };
        return connection;
      };
      try {
        assert.equal(
          (
            await call("/empleados", "POST", {
              name: prefix,
              surname: "Debe revertirse",
            })
          ).status,
          500,
        );
      } finally {
        pool.getConnection = original;
      }
      const [rolledBack] = await db.execute(
        "SELECT Id FROM Empleado WHERE Nombre=? AND Apellido=?",
        [prefix, "Debe revertirse"],
      );
      assert.equal(rolledBack.length, 0);

      // Bordes exactos de fecha: día argentino, no día UTC ni zona del navegador.
      const timestamp = Date.parse("2026-01-02T03:00:00Z");
      for (const time of [
        timestamp - 1,
        timestamp,
        timestamp + 86400000 - 1,
        timestamp + 86400000,
      ]) {
        await db.execute(
          "INSERT INTO auditoria_eventos(fecha_ms,actor_id,actor_nombre,modulo,accion,registro_id,detalle) VALUES (?,?,?,'empleados','crear',?,'{}')",
          [time, ids[0], prefix + "_0", id],
        );
      }
      const dated = await (
        await call(`/auditoria?${actor}&from=2026-01-02&to=2026-01-02`)
      ).json();
      assert.equal(dated.total, 2);
      await db.execute("UPDATE Usuario SET Nombre=? WHERE Id=?", [
        prefix + "_renamed",
        ids[0],
      ]);
      const historical = await (await call("/auditoria/" + event.id)).json();
      assert.equal(historical.actorName, prefix + "_0");
      assert.ok(!JSON.stringify(historical).includes(password));
      assert.ok(!JSON.stringify(historical).includes(hash));
      const spec = await (await fetch(base + "/docs-json")).json();
      assert.ok(spec.paths["/api/auditoria"]);
      assert.ok(spec.paths["/api/auditoria/{id}"]);
    } finally {
      await app?.close();
      for (const id of ids) {
        await db.execute("DELETE FROM auditoria_eventos WHERE actor_id=?", [
          id,
        ]);
        await db.execute("DELETE FROM sesiones WHERE usuario_id=?", [id]);
        await db.execute("DELETE FROM usuario_seguridad WHERE usuario_id=?", [
          id,
        ]);
        await db.execute("DELETE FROM Usuario WHERE Id=?", [id]);
      }
      const [extra] = await db.execute(
        "SELECT Id FROM Empleado WHERE Nombre=?",
        [prefix],
      );
      for (const id of new Set([...employees, ...extra.map((row) => row.Id)]))
        await db.execute("DELETE FROM Empleado WHERE Id=?", [id]);
      await db.end();
    }
  },
);
