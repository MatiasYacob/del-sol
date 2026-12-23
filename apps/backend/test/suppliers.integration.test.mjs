import { mysqlSecurity } from "../scripts/mysql-security.mjs";
// #==========# PROVEEDORES REALES: FIFO, SALDO A FAVOR, ROLLBACK Y CONCURRENCIA #==========#
import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import mysql from "mysql2/promise";
import * as argon2 from "argon2";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "../dist/app.module.js";
import { AuthService } from "../dist/auth/auth.service.js";
import { DatabaseService } from "../dist/database/database.service.js";
import { SuppliersRepository } from "../dist/suppliers/suppliers.repository.js";
import { supplierFinancial } from "../dist/suppliers/suppliers.validation.js";
import "./test-env.mjs";
test(
  "proveedores: roles, modelo, facturas, FIFO, créditos, aplicaciones, reintentos y cuenta concurrente",
  { timeout: 90000 },
  async () => {
    const db = await mysql.createConnection({
      ...mysqlSecurity(),
      host: process.env.DB_HOST,
      port: Number(process.env.DB_PORT || 3306),
      user: process.env.DB_USER,
      password: process.env.DB_PASSWORD,
      database: process.env.DB_NAME,
    });
    const prefix = "prov_" + randomBytes(5).toString("hex"),
      password = randomBytes(20).toString("hex"),
      users = [],
      employees = [],
      suppliers = [];
    let app;
    try {
      const [roles] = await db.query(
        "SELECT Id,`Descripción` AS name FROM Rol",
      );
      const hash = await argon2.hash(password);
      for (const role of [
        "Administrador del sistema",
        "Administrativo general",
        "Administrativo de ventas",
      ]) {
        const [e] = await db.execute(
          "INSERT INTO Empleado(Nombre,Apellido) VALUES (?,?)",
          [prefix, "Test"],
        );
        employees.push(e.insertId);
        const [u] = await db.execute(
          "INSERT INTO Usuario(Nombre,`Contraseña`,Id_empleado,Id_Rol) VALUES (?,?,?,?)",
          [
            prefix + users.length,
            hash,
            e.insertId,
            roles.find((r) => r.name === role).Id,
          ],
        );
        users.push(u.insertId);
        await db.execute(
          "INSERT INTO usuario_seguridad(usuario_id) VALUES (?)",
          [u.insertId],
        );
      }
      app = await NestFactory.create(AppModule, { logger: false });
      app.setGlobalPrefix("api");
      await app.listen(0, "127.0.0.1");
      const base = (await app.getUrl()) + "/api",
        headers = [];
      for (let i = 0; i < users.length; i++) {
        const token = await app.get(AuthService).login(prefix + i, password),
          session = await app.get(AuthService).findSession(token);
        headers.push({
          Cookie: `del_sol_session=${token}`,
          Origin: process.env.FRONTEND_ORIGIN,
          "X-CSRF-Token": session.csrfToken,
          "Content-Type": "application/json",
        });
      }
      const call = (path, method = "GET", body, h = headers[0]) =>
        fetch(base + path, {
          method,
          headers: h,
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        });
      const success = async (path, method = "GET", body, h) => {
        const r = await call(path, method, body, h);
        assert.ok(r.ok, await r.clone().text());
        return r.json();
      };
      const create = async (name = prefix) => {
        const value = await success(
          "/proveedores",
          "POST",
          { name, address: "Test 100" },
          headers[1],
        );
        suppliers.push(value.id);
        return value;
      };
      assert.equal((await fetch(base + "/proveedores")).status, 401);
      assert.equal(
        (await call("/proveedores", "GET", undefined, headers[2])).status,
        403,
      );
      assert.equal(
        (
          await call(
            "/proveedores",
            "POST",
            { name: prefix, address: "Test" },
            { ...headers[0], "X-CSRF-Token": "incorrecto" },
          )
        ).status,
        403,
      );
      const supplier = await create(),
        id = supplier.id,
        root = `/proveedores/${id}`;
      assert.equal(supplier.balance, "0.00");
      assert.equal(supplier.active, true);
      assert.equal(supplier.contact, null);
      const invoice = (
        number,
        amount,
        date = "2026-01-01",
        dueDate = "2026-02-01",
      ) => ({ number, amount, date, dueDate, requestId: randomUUID() });
      const pay = (receipt, amount) => ({
        receipt,
        amount,
        date: "2026-03-01",
        method: "transferencia",
        requestId: randomUUID(),
      });
      const credit = (number, amount, invoiceId = null) => ({
        number,
        amount,
        invoiceId,
        date: "2026-03-01",
        reason: "Devolución o bonificación de prueba",
        requestId: randomUUID(),
      });
      const get = () => success(root),
        applications = (kind, movement) =>
          success(`${root}/movimientos/${kind}/${movement}/aplicaciones`);
      const firstDraft = invoice("F-1", "100.00");
      const first = await success(root + "/facturas", "POST", firstDraft);
      const second = await success(
        root + "/facturas",
        "POST",
        invoice("F-2", "80.00", "2026-01-02", "2026-02-02"),
      );
      assert.equal(
        (await success(root + "/facturas", "POST", firstDraft)).id,
        first.id,
      );
      assert.equal(
        (
          await call(root + "/facturas", "POST", {
            ...firstDraft,
            amount: "101.00",
          })
        ).status,
        409,
      );
      assert.equal(
        (await call(root + "/facturas", "POST", invoice("F-1", "1.00"))).status,
        409,
      );
      assert.equal((await get()).debt, "180.00");
      assert.equal((await get()).overdueBalance, "180.00");
      const paymentDraft = pay(1, "120.00"),
        payment = await success(root + "/pagos", "POST", paymentDraft);
      assert.deepEqual(
        (await applications("payment", payment.id)).map((row) => [
          row.invoiceId,
          row.amount,
        ]),
        [
          [first.id, "100.00"],
          [second.id, "20.00"],
        ],
      );
      assert.equal(
        (await success(root + "/pagos", "POST", paymentDraft)).id,
        payment.id,
      );
      assert.equal((await get()).debt, "60.00");
      assert.equal((await get()).overdueBalance, "60.00");
      assert.equal(
        (await call(root + "/pagos", "POST", pay(2, "60.01"))).status,
        409,
      );
      assert.equal(
        (
          await call(root + "/pagos", "POST", {
            ...pay(2, "1.00"),
            date: "2025-01-01",
          })
        ).status,
        409,
      );
      const other = await create(prefix + "_other"),
        foreign = await success(
          `/proveedores/${other.id}/facturas`,
          "POST",
          invoice("F-OTHER", "10.00"),
        );
      assert.equal(
        (
          await call(
            root + "/notas-credito",
            "POST",
            credit("N-X", "1.00", foreign.id),
          )
        ).status,
        409,
      );
      assert.equal(
        (await call(`${root}/movimientos/invoice/${foreign.id}/aplicaciones`))
          .status,
        404,
      );
      const noteDraft = credit("N-1", "100.00", second.id),
        note = await success(root + "/notas-credito", "POST", noteDraft);
      assert.equal(
        (await success(root + "/notas-credito", "POST", noteDraft)).id,
        note.id,
      );
      assert.equal((await get()).credit, "40.00");
      assert.equal((await get()).balance, "-40.00");
      assert.equal((await get()).overdueBalance, "0.00");
      assert.deepEqual(
        (await applications("credit", note.id)).map((row) => [
          row.invoiceId,
          row.amount,
        ]),
        [[second.id, "60.00"]],
      );
      const third = await success(
        root + "/facturas",
        "POST",
        invoice("F-3", "25.00", "2026-02-10", "2026-02-20"),
      );
      assert.equal((await get()).credit, "15.00");
      assert.equal(
        (await applications("invoice", third.id))[0].amount,
        "25.00",
      );
      const fourth = await success(
        root + "/facturas",
        "POST",
        invoice("F-4", "15.50", "2026-02-11", "2026-02-20"),
      );
      assert.equal((await get()).debt, "0.50");
      assert.equal((await get()).credit, "0.00");
      await success(root + "/notas-credito", "POST", credit("N-2", "1.00"));
      assert.equal((await get()).balance, "-0.50");
      assert.equal((await get()).credit, "0.50");
      assert.equal(
        (await call(root + "/status", "PATCH", { active: false })).status,
        409,
      );
      await success(root + "/facturas", "POST", invoice("F-5", "0.50"));
      assert.equal((await get()).balance, "0.00");
      const history = await success(
        root + "/movimientos?kind=invoice&pageSize=1",
      );
      assert.equal(history.total, 5);
      assert.equal(history.items.length, 1);
      assert.equal(
        (await success(root + "/movimientos?from=2026-03-01&to=2026-03-01"))
          .total,
        3,
      );
      await success(root + "/status", "PATCH", { active: false });
      assert.equal(
        (await call(root + "/facturas", "POST", invoice("F-INACTIVE", "1.00")))
          .status,
        409,
      );
      assert.equal(
        (await success(root + "/facturas", "POST", firstDraft)).id,
        first.id,
      );
      await success(root + "/status", "PATCH", { active: true });
      const concurrent = await create(prefix + "_race");
      await success(
        `/proveedores/${concurrent.id}/facturas`,
        "POST",
        invoice("F-RACE", "100.00"),
      );
      const responses = await Promise.all([
        call(
          `/proveedores/${concurrent.id}/pagos`,
          "POST",
          pay(101, "75.00"),
          headers[0],
        ),
        call(
          `/proveedores/${concurrent.id}/pagos`,
          "POST",
          pay(102, "75.00"),
          headers[1],
        ),
      ]);
      assert.deepEqual(responses.map((r) => r.status).sort(), [201, 409]);
      assert.equal(
        (await success(`/proveedores/${concurrent.id}`)).debt,
        "25.00",
      );
      // La nota se aplica primero a su factura, aunque exista otra más antigua.
      const target = await create(prefix + "_target"),
        old = await success(
          `/proveedores/${target.id}/facturas`,
          "POST",
          invoice("T-1", "10.00"),
        ),
        recent = await success(
          `/proveedores/${target.id}/facturas`,
          "POST",
          invoice("T-2", "10.00", "2026-02-01", "2026-02-10"),
        );
      const targeted = await success(
        `/proveedores/${target.id}/notas-credito`,
        "POST",
        credit("T-N", "15.00", recent.id),
      );
      const [ap] = await db.execute(
        "SELECT Id_Factura,Monto FROM Aplicacion_Cuenta_Proveedor WHERE Id_Nota_Credito_Proveedor=? ORDER BY Id",
        [targeted.id],
      );
      assert.deepEqual(
        ap.map((row) => [row.Id_Factura, row.Monto]),
        [
          [recent.id, "10.00"],
          [old.id, "5.00"],
        ],
      );
      // Precisión máxima y reversión al exceder DECIMAL.
      const maximum = await create(prefix + "_max");
      await success(
        `/proveedores/${maximum.id}/facturas`,
        "POST",
        invoice("MAX", "99999999999999999999.99"),
      );
      assert.equal(
        (
          await call(
            `/proveedores/${maximum.id}/facturas`,
            "POST",
            invoice("OVER", "0.01"),
          )
        ).status,
        409,
      );
      const listed = await success(
        `/proveedores?search=${prefix}&debt=overdue&pageSize=1`,
      );
      assert.ok(listed.total >= 3);
      assert.equal(listed.items.length, 1);
      assert.equal(
        (
          await call(root, "PATCH", {
            name: prefix,
            address: "Test",
            balance: "0.00",
          })
        ).status,
        400,
      );
      // El permiso también se valida dentro de la transacción, sin depender del guard.
      await assert.rejects(
        app
          .get(SuppliersRepository)
          .financial(
            String(users[2]),
            id,
            supplierFinancial(invoice("NO-ROLE", "1.00"), "invoice"),
          ),
        /administrar proveedores/,
      );
      // Auditoría fallida: ni factura, ni saldo ni aplicaciones quedan confirmados.
      const pool = app.get(DatabaseService).pool,
        originalGet = pool.getConnection;
      pool.getConnection = async function () {
        const c = await originalGet.call(this),
          execute = c.execute,
          release = c.release;
        c.execute = async function (sql, params) {
          if (
            typeof sql === "string" &&
            sql.includes("INSERT INTO auditoria_eventos")
          )
            throw Error("Auditoría fallida de prueba");
          return execute.call(this, sql, params);
        };
        c.release = function () {
          c.execute = execute;
          c.release = release;
          return release.call(this);
        };
        return c;
      };
      try {
        assert.equal(
          (await call(root + "/facturas", "POST", invoice("ROLLBACK", "1.00")))
            .status,
          500,
        );
      } finally {
        pool.getConnection = originalGet;
      }
      assert.equal((await get()).balance, "0.00");
      assert.equal(
        (await success(root + "/movimientos?search=ROLLBACK")).total,
        0,
      );
      const [columns] = await db.query(
        "SELECT TABLE_NAME AS t,COLUMN_NAME AS c,DATA_TYPE AS type FROM information_schema.columns WHERE table_schema=DATABASE() AND TABLE_NAME IN ('Proveedor','Factura','Cuenta_Con_Proveedor','Pago_a_Proveedor')",
      );
      assert.ok(columns.some((c) => c.t === "Proveedor" && c.c === "Contacto"));
      assert.ok(!columns.some((c) => c.t === "Proveedor" && c.c === "activo"));
      for (const name of [
        "Factura",
        "Cuenta_Con_Proveedor",
        "Pago_a_Proveedor",
      ])
        assert.ok(columns.some((c) => c.t === name && c.type === "decimal"));
    } finally {
      await app?.close();
      for (const id of suppliers) {
        await db.execute(
          "DELETE ap FROM Aplicacion_Cuenta_Proveedor ap JOIN Factura f ON f.Id=ap.Id_Factura WHERE f.Id_Proveedor=?",
          [id],
        );
        await db.execute(
          "DELETE FROM Nota_Credito_Proveedor WHERE Id_Proveedor=?",
          [id],
        );
        await db.execute("DELETE FROM Pago_a_Proveedor WHERE Id_Proveedor=?", [
          id,
        ]);
        await db.execute("DELETE FROM Factura WHERE Id_Proveedor=?", [id]);
        await db.execute(
          "DELETE FROM Cuenta_Con_Proveedor WHERE Id_Proveedor=?",
          [id],
        );
        await db.execute("DELETE FROM proveedor_estado WHERE proveedor_id=?", [
          id,
        ]);
        await db.execute("DELETE FROM Proveedor WHERE Id=?", [id]);
      }
      for (const id of users) {
        await db.execute("DELETE FROM auditoria_eventos WHERE actor_id=?", [
          id,
        ]);
        await db.execute("DELETE FROM sesiones WHERE usuario_id=?", [id]);
        await db.execute("DELETE FROM usuario_seguridad WHERE usuario_id=?", [
          id,
        ]);
        await db.execute("DELETE FROM Usuario WHERE Id=?", [id]);
      }
      for (const id of employees)
        await db.execute("DELETE FROM Empleado WHERE Id=?", [id]);
      await db.end();
    }
  },
);
