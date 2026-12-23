import { mysqlSecurity } from "../scripts/mysql-security.mjs";
// #==========# REMITOS REALES; AISLAMIENTO Y LIMPIEZA DE DATOS PROPIOS #==========#
import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import mysql from "mysql2/promise";
import * as argon2 from "argon2";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "../dist/app.module.js";
import { AuthService } from "../dist/auth/auth.service.js";
import { DatabaseService } from "../dist/database/database.service.js";

import "./test-env.mjs";
test(
  "correcciones: importes, anulaciones, stock, FIFO, versiones, permisos y rollback",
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
    const prefix = "corr_" + randomBytes(5).toString("hex"),
      password = randomBytes(20).toString("hex");
    const users = [],
      employees = [];
    let app, brand, product, zone, client;
    try {
      const [roles] = await db.query(
        "SELECT Id,`Descripción` AS name FROM Rol",
      );
      const hash = await argon2.hash(password);
      for (const role of [
        "Administrador del sistema",
        "Administrativo general",
        "Administrativo de ventas",
        null,
      ]) {
        const [e] = await db.execute(
          "INSERT INTO Empleado(Nombre,Apellido) VALUES (?,?)",
          [prefix, "Test"],
        );
        employees.push(e.insertId);
        const [u] = await db.execute(
          "INSERT INTO Usuario(Nombre,`Contraseña`,Id_empleado,Id_Rol) VALUES (?,?,?,?)",
          [
            prefix + "_" + users.length,
            hash,
            e.insertId,
            role ? roles.find((r) => r.name === role).Id : null,
          ],
        );
        users.push(u.insertId);
        await db.execute(
          "INSERT INTO usuario_seguridad(usuario_id) VALUES (?)",
          [u.insertId],
        );
      }
      const [b] = await db.execute(
        "INSERT INTO Marca(`Descripción`) VALUES (?)",
        [prefix],
      );
      brand = b.insertId;
      const [p] = await db.execute(
        "INSERT INTO Produto(`Código`,Nombre,Id_Marca,Precio_Mayorista) VALUES (?,?,?,?)",
        [prefix, prefix, brand, "100.25"],
      );
      product = p.insertId;
      await db.execute("INSERT INTO producto_estado(producto_id) VALUES (?)", [
        product,
      ]);
      for (const local of [1, 2, 3])
        await db.execute(
          "INSERT INTO Stock_Producto(Id_Producto,Stock,Stock_Minimo,Local) VALUES (?,20,0,?)",
          [product, local],
        );
      app = await NestFactory.create(AppModule, { logger: false });
      app.setGlobalPrefix("api");
      await app.listen(0, "127.0.0.1");
      const base = (await app.getUrl()) + "/api",
        auth = app.get(AuthService),
        headers = [];
      for (let i = 0; i < users.length; i++) {
        const token = await auth.login(prefix + "_" + i, password),
          session = await auth.findSession(token);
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
      // Cajas de prueba: los cobros siempre deben tener un local y un turno.
      for (let i = 0; i < 3; i++)
        assert.equal(
          (
            await call(
              "/caja",
              "POST",
              { local: 1, fund: "10000.00", requestId: randomUUID() },
              headers[i],
            )
          ).status,
          201,
        );
      const z = await (
        await call("/zonas", "POST", { description: prefix })
      ).json();
      zone = z.id;
      const contact = {
        name: prefix,
        address: "Test 100",
        phone: "TEST",
        email: "test@demo.invalid",
        zoneId: zone,
      };
      const cr = await call("/clientes", "POST", contact);
      assert.equal(cr.status, 201);
      client = (await cr.json()).id;
      const opening = await call(`/clientes/${client}/saldo-inicial`, "POST", {
        amount: "1000.00",
        reason: prefix,
        requestId: randomUUID(),
      });
      assert.equal(opening.status, 201);
      await db.execute(
        "UPDATE auditoria_eventos SET fecha_ms=? WHERE actor_id=? AND accion='saldo_inicial'",
        [Date.now() - 45 * 86400000, users[0]],
      );
      const detail = async () => (await call(`/clientes/${client}`)).json();
      const stock = async () =>
        Number(
          (
            await db.execute(
              "SELECT Stock FROM Stock_Producto WHERE Id_Producto=? AND Local=1",
              [product],
            )
          )[0][0].Stock,
        );
      const history = async () =>
        (await call(`/clientes/${client}/movimientos?pageSize=50`)).json();
      const baseInput = {
        mode: "modify",
        reason: "Error de carga de prueba",
        expectedVersion: 0,
      };
      const correct = (event, input, h = headers[0]) =>
        call(
          `/clientes/${client}/movimientos/${event}/correcciones`,
          "POST",
          { ...baseInput, requestId: randomUUID(), ...input },
          h,
        );
      const salePayload = {
        clientId: client,
        local: 1,
        items: [{ productId: product, quantity: 2 }],
        requestId: randomUUID(),
      };
      const sale = await (await call("/ventas", "POST", salePayload)).json();
      const payment = await (
        await call(
          `/clientes/${client}/pagos`,
          "POST",
          { amount: "400.00", method: "efectivo", requestId: randomUUID() },
          headers[2],
        )
      ).json();
      let entries = (await history()).items;
      const payEvent = entries.find((row) => row.action === "pagar"),
        saleEvent = entries.find((row) => row.module === "ventas"),
        openingEvent = entries.find((row) => row.action === "saldo_inicial");
      assert.ok(payEvent && saleEvent && openingEvent);
      assert.equal(
        (await correct(payEvent.id, { amount: "500.25" }, headers[2])).status,
        403,
      );
      assert.equal(
        (await correct(payEvent.id, { amount: "500.25" }, headers[3])).status,
        403,
      );
      assert.equal(
        (
          await correct(
            payEvent.id,
            { amount: "500.25" },
            { ...headers[0], "X-CSRF-Token": "" },
          )
        ).status,
        403,
      );
      assert.equal(
        (await correct(payEvent.id, { amount: "500.25", reason: "" })).status,
        400,
      );
      const payload = {
        amount: "500.25",
        method: "transferencia",
        reference: "CORREGIDO",
        note: "Error de medio e importe",
        requestId: randomUUID(),
      };
      const modified = await correct(payEvent.id, payload);
      assert.equal(modified.status, 201);
      assert.equal((await detail()).balance, "700.25");
      assert.equal((await detail()).overdueBalance, "499.75");
      const replay = await (await correct(payEvent.id, payload)).json();
      assert.equal(replay.replayed, true);
      assert.equal((await detail()).balance, "700.25");
      assert.equal(
        (await correct(payEvent.id, { amount: "2000.00", expectedVersion: 1 }))
          .status,
        409,
      );
      assert.equal((await detail()).balance, "700.25");
      assert.equal(
        (await correct(payEvent.id, { amount: "600.00" })).status,
        409,
      );
      assert.equal(
        (await correct(payEvent.id, { ...payload, amount: "600.00" })).status,
        409,
      );
      const [original] = await db.execute(
        "SELECT detalle,fecha_ms FROM auditoria_eventos WHERE id=?",
        [payEvent.id],
      );
      const originalDetail =
        typeof original[0].detalle === "string"
          ? JSON.parse(original[0].detalle)
          : original[0].detalle;
      assert.equal(originalDetail.after.amount, "400.00");
      entries = (await history()).items;
      const current = entries.find((row) => row.id === payEvent.id);
      assert.equal(current.current.amount, "500.25");
      assert.equal(current.version, 1);
      assert.equal(current.current.method, "transferencia");
      assert.equal(
        current.occurredAt,
        new Date(Number(original[0].fecha_ms)).toISOString(),
      );
      const race = await Promise.all(
        [0, 1].map((index) =>
          correct(
            payEvent.id,
            { amount: index ? "700.00" : "600.00", expectedVersion: 1 },
            headers[index],
          ),
        ),
      );
      assert.equal(race.filter((r) => r.status === 201).length, 1);
      assert.equal(race.filter((r) => r.status === 409).length, 1);
      assert.equal(
        (await correct(payEvent.id, { mode: "cancel", expectedVersion: 2 }))
          .status,
        201,
      );
      assert.equal((await detail()).balance, "1200.50");
      assert.equal((await detail()).overdueBalance, "1000.00");
      assert.equal(
        (await correct(payEvent.id, { mode: "cancel", expectedVersion: 3 }))
          .status,
        409,
      );
      assert.equal(
        (await correct(openingEvent.id, { amount: "800.00" })).status,
        201,
      );
      assert.equal((await detail()).balance, "1000.50");
      assert.equal((await detail()).overdueBalance, "800.00");
      assert.equal(
        (
          await correct(saleEvent.id, {
            items: [{ productId: product, quantity: 3 }],
            note: "Cantidad corregida",
          })
        ).status,
        201,
      );
      assert.equal(await stock(), 17);
      assert.equal((await detail()).balance, "1100.75");
      assert.equal((await detail()).nextDueAmount, "300.75");
      assert.equal(
        (
          await correct(saleEvent.id, {
            expectedVersion: 1,
            items: [{ productId: product, quantity: 100 }],
          })
        ).status,
        409,
      );
      assert.equal(await stock(), 17);
      // Un fallo de auditoría revierte el saldo y la versión técnica.
      const pool = app.get(DatabaseService).pool,
        originalGet = pool.getConnection.bind(pool);
      pool.getConnection = async () => {
        const c = await originalGet(),
          execute = c.execute.bind(c),
          release = c.release.bind(c);
        c.execute = (sql, params) =>
          sql.includes("INSERT INTO auditoria_eventos")
            ? Promise.reject(new Error("Rollback de prueba"))
            : execute(sql, params);
        c.release = () => {
          c.execute = execute;
          c.release = release;
          release();
        };
        return c;
      };
      try {
        assert.equal(
          (
            await correct(openingEvent.id, {
              expectedVersion: 1,
              amount: "900.00",
            })
          ).status,
          500,
        );
      } finally {
        pool.getConnection = originalGet;
      }
      assert.equal((await detail()).balance, "1100.75");
      assert.equal(
        (await history()).items.find((row) => row.id === openingEvent.id)
          .version,
        1,
      );
      assert.equal(
        (await correct(saleEvent.id, { mode: "cancel", expectedVersion: 1 }))
          .status,
        201,
      );
      assert.equal(await stock(), 20);
      assert.equal((await detail()).balance, "800.00");
      assert.equal((await detail()).nextDueAmount, null);
      const saleList = await (await call("/ventas?search=" + prefix)).json();
      assert.ok(saleList.items[0].cancelled);
      assert.equal(
        (await correct(openingEvent.id, { mode: "cancel", expectedVersion: 1 }))
          .status,
        201,
      );
      assert.equal((await detail()).balance, "0.00");
      assert.equal((await detail()).overdueBalance, "0.00");
      const sale2 = await (
        await call("/ventas", "POST", {
          ...salePayload,
          items: [{ productId: product, quantity: 1 }],
          requestId: randomUUID(),
        })
      ).json();
      await call(`/clientes/${client}/pagos`, "POST", {
        amount: "100.25",
        method: "efectivo",
        requestId: randomUUID(),
      });
      entries = (await history()).items;
      const sale2Event = entries.find(
          (row) =>
            row.module === "ventas" &&
            row.detail.after.reference === `Remito ${sale2.number}`,
        ),
        pay2Event = entries.find(
          (row) => row.action === "pagar" && !row.cancelled,
        );
      assert.equal(
        (await correct(sale2Event.id, { mode: "cancel" })).status,
        409,
      );
      assert.equal(
        (await correct(pay2Event.id, { mode: "cancel" })).status,
        201,
      );
      assert.equal(
        (await correct(sale2Event.id, { mode: "cancel" })).status,
        201,
      );
      assert.equal(await stock(), 20);
      assert.equal((await detail()).balance, "0.00");
      const [physical] = await db.execute(
        "SELECT COUNT(*) AS count FROM Pago_Cte WHERE ID_Cliente=?",
        [client],
      );
      assert.equal(physical[0].count, 2);
      assert.ok(
        (await history()).items.filter(
          (row) => row.module === "correcciones_clientes",
        ).length >= 8,
      );
    } finally {
      await app?.close();
      for (const id of users) {
        await db.execute("DELETE FROM Movimiento_Caja WHERE Id_Usuario=?", [
          id,
        ]);
        await db.execute("DELETE FROM Caja_Turno WHERE Id_Usuario=?", [id]);
      }
      if (client)
        await db.execute(
          "DELETE k FROM movimiento_correccion k JOIN Cuenta_Cte c ON c.Id=k.cuenta_id WHERE c.ID_Cliente=?",
          [client],
        );
      for (const id of users)
        await db.execute("DELETE FROM auditoria_eventos WHERE actor_id=?", [
          id,
        ]);
      if (client) {
        const [rows] = await db.execute(
          "SELECT Id FROM Remito WHERE Id_Cliente=?",
          [client],
        );
        for (const r of rows) {
          await db.execute("DELETE FROM Detalle_Remito WHERE Id_Remito=?", [
            r.Id,
          ]);
          await db.execute("DELETE FROM remito_operacion WHERE remito_id=?", [
            r.Id,
          ]);
          await db.execute("DELETE FROM Remito WHERE Id=?", [r.Id]);
        }
        await db.execute("DELETE FROM Pago_Cte WHERE ID_Cliente=?", [client]);
        await db.execute("DELETE FROM Cuenta_Cte WHERE ID_Cliente=?", [client]);
        await db.execute("DELETE FROM Cliente WHERE id=?", [client]);
      }
      if (zone) await db.execute("DELETE FROM Zona WHERE Id=?", [zone]);
      if (product) {
        await db.execute("DELETE FROM Stock_Producto WHERE Id_Producto=?", [
          product,
        ]);
        await db.execute("DELETE FROM producto_estado WHERE producto_id=?", [
          product,
        ]);
        await db.execute("DELETE FROM Produto WHERE Id=?", [product]);
      }
      if (brand) await db.execute("DELETE FROM Marca WHERE Id=?", [brand]);
      for (const id of users) {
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
