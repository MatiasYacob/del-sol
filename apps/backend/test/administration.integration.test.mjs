// #==========# INTEGRACIÓN EN DESARROLLO CON CUENTAS TEMPORALES #==========#
// No cambia las cuentas existentes. Elimina únicamente los registros de la prueba.
import test from "node:test";
import assert from "node:assert/strict";
import { loadEnvFile } from "node:process";
import { fileURLToPath } from "node:url";
import { randomBytes } from "node:crypto";
import mysql from "mysql2/promise";
import * as argon2 from "argon2";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "../dist/app.module.js";
import { AuthService } from "../dist/auth/auth.service.js";
import { setupSwagger } from "../dist/config/swagger.config.js";

loadEnvFile(fileURLToPath(new URL("../.env", import.meta.url)));

test(
  "administración: permisos, altas, edición, estados, hashes y rollback",
  { timeout: 60000 },
  async () => {
    const db = await mysql.createConnection({
      host: process.env.DB_HOST,
      port: Number(process.env.DB_PORT || 3306),
      user: process.env.DB_USER,
      password: process.env.DB_PASSWORD,
      database: process.env.DB_NAME,
    });
    const prefix = `mod_${randomBytes(6).toString("hex")}`;
    const password = randomBytes(20).toString("hex");
    const users = new Set();
    const employees = new Set();
    let app;
    try {
      const [roles] = await db.query(
        "SELECT Id AS id, `Descripción` AS description FROM Rol",
      );
      const adminRole = roles.find(
        (role) => role.description === "Administrador del sistema",
      ).id;
      const salesRole = roles.find(
        (role) => role.description === "Administrativo de ventas",
      ).id;
      const generalRole = roles.find(
        (role) => role.description === "Administrativo general",
      ).id;
      const hash = await argon2.hash(password, { type: argon2.argon2id });
      async function fixture(suffix, role) {
        const [employee] = await db.execute(
          "INSERT INTO Empleado (Nombre,Apellido) VALUES (?,?)",
          [prefix, suffix],
        );
        employees.add(employee.insertId);
        const [user] = await db.execute(
          "INSERT INTO Usuario (Nombre,`Contraseña`,Id_empleado,Id_Rol) VALUES (?,?,?,?)",
          [`${prefix}_${suffix}`, hash, employee.insertId, role],
        );
        users.add(user.insertId);
        await db.execute(
          "INSERT INTO usuario_seguridad (usuario_id) VALUES (?)",
          [user.insertId],
        );
        return { id: user.insertId, username: `${prefix}_${suffix}` };
      }
      const admin = await fixture("admin", adminRole);
      const sales = await fixture("sales", salesRole);
      const general = await fixture("general", generalRole);
      app = await NestFactory.create(AppModule, { logger: false });
      app.setGlobalPrefix("api");
      setupSwagger(app);
      await app.listen(0, "127.0.0.1");
      const base = (await app.getUrl()) + "/api";
      const auth = app.get(AuthService);
      async function session(username, pwd = password) {
        const token = await auth.login(username, pwd);
        const data = await auth.findSession(token);
        return {
          Cookie: `del_sol_session=${token}`,
          Origin: process.env.FRONTEND_ORIGIN,
          "X-CSRF-Token": data.csrfToken,
          "Content-Type": "application/json",
        };
      }
      const headers = await session(admin.username);
      const call = (path, method = "GET", body, h = headers) =>
        fetch(base + path, {
          method,
          headers: h,
          ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
        });
      assert.equal((await call("/usuarios", "GET", undefined, {})).status, 401);
      for (const user of [sales, general]) {
        const restricted = await session(user.username);
        assert.equal(
          (await call("/usuarios", "GET", undefined, restricted)).status,
          403,
        );
        assert.equal(
          (await call("/empleados", "POST", {}, restricted)).status,
          403,
        );
        assert.equal(
          (await call("/roles", "GET", undefined, restricted)).status,
          403,
        );
      }
      assert.equal(
        (
          await call(
            "/usuarios",
            "POST",
            {},
            {
              Cookie: headers.Cookie,
              Origin: headers.Origin,
              "Content-Type": "application/json",
            },
          )
        ).status,
        403,
      );
      assert.equal((await call("/usuarios?pageSize=51")).status, 400);
      const catalog = await (await call("/roles")).json();
      assert.equal(catalog.length, 3);
      const employee = {
        name: prefix,
        surname: "Creado",
        document: 12345678,
        phone: "123456",
      };
      const payload = {
        username: `${prefix}_new`,
        roleId: salesRole,
        employee,
        password,
        confirmation: password,
      };
      const createdResponse = await call("/usuarios", "POST", payload);
      assert.equal(
        createdResponse.status,
        201,
        await createdResponse.clone().text(),
      );
      const created = await createdResponse.json();
      users.add(created.id);
      employees.add(created.employeeId);
      assert.equal(created.roleId, salesRole);
      assert.equal(created.name, prefix);
      assert.equal((await call("/usuarios", "POST", payload)).status, 409);
      const [employeeCount] = await db.execute(
        "SELECT COUNT(*) AS count FROM Empleado WHERE Nombre=? AND Apellido=?",
        [prefix, "Creado"],
      );
      assert.equal(Number(employeeCount[0].count), 1);
      assert.equal(
        (
          await call("/usuarios", "POST", {
            ...payload,
            username: `${prefix}_badrole`,
            roleId: 2147483647,
          })
        ).status,
        404,
      );
      assert.equal(
        (
          await call("/empleados", "POST", {
            ...employee,
            document: 2147483648,
          })
        ).status,
        400,
      );
      const listResponse = await call(`/usuarios?search=${prefix}&pageSize=2`);
      assert.equal(listResponse.headers.get("cache-control"), "no-store");
      const listing = await listResponse.json();
      assert.equal(listing.items.length, 2);
      assert.equal(listing.total, 4);
      const rawList = JSON.stringify(listing);
      assert.equal(rawList.includes("$argon2"), false);
      assert.equal(rawList.includes("password"), false);
      assert.equal(rawList.includes("Contraseña"), false);
      const employeeResponse = await call("/empleados", "POST", {
        ...employee,
        surname: "Separado",
        document: null,
        phone: null,
      });
      assert.equal(employeeResponse.status, 201);
      const otherEmployee = await employeeResponse.json();
      employees.add(otherEmployee.id);
      const editedEmployee = await call(
        `/empleados/${otherEmployee.id}`,
        "PATCH",
        { ...employee, surname: "Actualizado" },
      );
      assert.equal(editedEmployee.status, 200);
      const beforeEditSession = await session(created.username);
      const editedResponse = await call(`/usuarios/${created.id}`, "PATCH", {
        username: `${prefix}_edited`,
        roleId: generalRole,
        employeeId: otherEmployee.id,
      });
      assert.equal(editedResponse.status, 200);
      const edited = await editedResponse.json();
      assert.equal(edited.roleId, generalRole);
      assert.equal(edited.surname, "Actualizado");
      assert.equal(
        (await call("/auth/me", "GET", undefined, beforeEditSession)).status,
        401,
      );
      const activeSession = await session(edited.username);
      assert.equal(
        (
          await call(`/usuarios/${created.id}/status`, "PATCH", {
            active: false,
          })
        ).status,
        200,
      );
      assert.equal(
        (await call("/auth/me", "GET", undefined, activeSession)).status,
        401,
      );
      await assert.rejects(
        auth.login(edited.username, password),
        (error) => error.getStatus() === 401,
      );
      const inactive = await (
        await call(`/usuarios?search=${prefix}&active=false`)
      ).json();
      assert.equal(inactive.total, 1);
      assert.equal(
        (
          await call(`/usuarios/${created.id}/status`, "PATCH", {
            active: true,
          })
        ).status,
        200,
      );
      const resetSession = await session(edited.username);
      const nextPassword = randomBytes(20).toString("hex");
      assert.equal(
        (
          await call(`/usuarios/${created.id}/password`, "POST", {
            password: nextPassword,
            confirmation: "diferente",
          })
        ).status,
        400,
      );
      assert.equal(
        (
          await call(`/usuarios/${created.id}/password`, "POST", {
            password: nextPassword,
            confirmation: nextPassword,
          })
        ).status,
        204,
      );
      assert.equal(
        (await call("/auth/me", "GET", undefined, resetSession)).status,
        401,
      );
      await assert.rejects(
        auth.login(edited.username, password),
        (error) => error.getStatus() === 401,
      );
      assert.equal(
        (
          await auth.findSession(
            await auth.login(edited.username, nextPassword),
          )
        ).user.username,
        edited.username,
      );
      const [stored] = await db.execute(
        "SELECT `Contraseña` AS hash FROM Usuario WHERE Id=?",
        [created.id],
      );
      assert.ok(await argon2.verify(stored[0].hash, nextPassword));
      const concurrentBody = {
        ...payload,
        username: `${prefix}_race`,
        employee: { ...employee, surname: "Concurrente" },
      };
      const concurrent = await Promise.all([
        call("/usuarios", "POST", concurrentBody),
        call("/usuarios", "POST", concurrentBody),
      ]);
      assert.deepEqual(
        concurrent.map((response) => response.status).sort(),
        [201, 409],
      );
      const raced = await concurrent
        .find((response) => response.status === 201)
        .json();
      users.add(raced.id);
      employees.add(raced.employeeId);
      const [raceCount] = await db.execute(
        "SELECT COUNT(*) AS count FROM Empleado WHERE Nombre=? AND Apellido=?",
        [prefix, "Concurrente"],
      );
      assert.equal(Number(raceCount[0].count), 1);
      const spec = await (await fetch(base + "/docs-json")).json();
      assert.ok(spec.paths["/api/usuarios"]);
      assert.ok(spec.paths["/api/empleados"]);
      assert.ok(spec.paths["/api/usuarios/{id}/password"]);
      // Las operaciones confirmadas se auditan en la misma transacción.
      const audit = await (await call(`/auditoria?actorId=${admin.id}&module=usuarios&pageSize=50`)).json();
      for (const action of ["crear", "editar", "activar", "desactivar", "restablecer_password"])
        assert.ok(audit.items.some((event) => event.action === action), action);
      assert.equal(audit.items.filter((event) => event.action === "crear").length, 2,
        "El alta duplicada y la carrera revertida no dejan eventos fantasma");
      const passwordEvent = audit.items.find((event) => event.action === "restablecer_password");
      const passwordDetail = await (await call(`/auditoria/${passwordEvent.id}`)).json();
      assert.deepEqual(passwordDetail.detail, { before: null, after: null });
      assert.ok(!JSON.stringify(passwordDetail).includes(nextPassword));
    } finally {
      await app?.close();
      // Solo identidades con prefijo generado por esta prueba, nunca cuentas reales.
      const [remainingUsers] = await db.execute(
        "SELECT Id FROM Usuario WHERE LEFT(Nombre,?)=?",
        [prefix.length, prefix],
      );
      for (const user of remainingUsers) users.add(user.Id);
      for (const id of users) {
        await db.execute("DELETE FROM auditoria_eventos WHERE actor_id=?", [id]);
        await db.execute("DELETE FROM sesiones WHERE usuario_id=?", [id]);
        await db.execute("DELETE FROM usuario_seguridad WHERE usuario_id=?", [
          id,
        ]);
        await db.execute("DELETE FROM Usuario WHERE Id=?", [id]);
      }
      const [remainingEmployees] = await db.execute(
        "SELECT Id FROM Empleado WHERE Nombre=?",
        [prefix],
      );
      for (const employee of remainingEmployees) employees.add(employee.Id);
      for (const id of employees)
        await db.execute("DELETE FROM Empleado WHERE Id=?", [id]);
      await db.end();
    }
  },
);
