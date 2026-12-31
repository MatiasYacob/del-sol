import { mysqlSecurity } from "../scripts/mysql-security.mjs";
// #==========# CAMBIO GLOBAL: EJECUTAR SOLO EN UNA BASE AISLADA #==========#
import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID, randomBytes } from "node:crypto";
import mysql from "mysql2/promise";
import * as argon2 from "argon2";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "../dist/app.module.js";
import { AuthService } from "../dist/auth/auth.service.js";
import { DatabaseService } from "../dist/database/database.service.js";
import "./test-env.mjs";
// Evita que una suite altere el modo global mientras el usuario trabaja.
if (
  !/^del_sol_stock_test_[a-f0-9]{12}$/.test(process.env.DB_NAME || "") ||
  process.env.STOCK_MODE_TEST_DATABASE !== process.env.DB_NAME
)
  throw Error(
    "Esta prueba requiere una base desechable del_sol_stock_test_ y STOCK_MODE_TEST_DATABASE coincidente.",
  );
test(
  "stock opcional: permisos, versión, ventas, devoluciones, correcciones y conservación de existencias",
  { timeout: 90000 },
  async () => {
    const db = await mysql.createConnection({
      ...mysqlSecurity(),
      host: process.env.DB_HOST,
      port: Number(process.env.DB_PORT),
      user: process.env.DB_USER,
      password: process.env.DB_PASSWORD,
      database: process.env.DB_NAME,
    });
    let app;
    const prefix = "stock_" + randomBytes(4).toString("hex"),
      password = randomBytes(20).toString("hex");
    try {
      const [roles] = await db.query(
        "SELECT Id,`Descripción` AS name FROM Rol",
      );
      const users = [];
      for (const role of [
        "Administrador del sistema",
        "Administrativo de ventas",
      ]) {
        const [e] = await db.execute(
          "INSERT INTO Empleado(Nombre,Apellido) VALUES (?,?)",
          [prefix, "Test"],
        );
        const [u] = await db.execute(
          "INSERT INTO Usuario(Nombre,`Contraseña`,Id_empleado,Id_Rol) VALUES (?,?,?,?)",
          [
            prefix + users.length,
            await argon2.hash(password),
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
      const base = (await app.getUrl()) + "/api";
      const headers = [];
      for (let i = 0; i < users.length; i++) {
        const token = await app.get(AuthService).login(prefix + i, password);
        const session = await app.get(AuthService).findSession(token);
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
      const success = async (path, method, body) => {
        const response = await call(path, method, body);
        assert.ok(response.ok, await response.clone().text());
        return response.json();
      };
      let mode = await success("/configuracion/stock");
      assert.equal(mode.enabled, true);
      assert.equal((await fetch(base + "/configuracion/stock")).status, 401);
      assert.equal(
        (
          await call(
            "/configuracion/stock",
            "PATCH",
            { enabled: false, expectedVersion: mode.version },
            headers[1],
          )
        ).status,
        403,
      );
      assert.equal(
        (
          await call(
            "/configuracion/stock",
            "PATCH",
            { enabled: false, expectedVersion: mode.version },
            { ...headers[0], "X-CSRF-Token": "incorrecto" },
          )
        ).status,
        403,
      );
      assert.equal(
        (
          await call("/configuracion/stock", "PATCH", {
            enabled: "false",
            expectedVersion: mode.version,
          })
        ).status,
        400,
      );
      const toggle = async (enabled) => {
        mode = await success("/configuracion/stock", "PATCH", {
          enabled,
          expectedVersion: mode.version,
        });
        return mode;
      };
      const brand = (await success("/marcas", "POST", { description: prefix }))
        .id;
      const product = (
        await success("/productos", "POST", {
          code: prefix,
          name: prefix,
          brandId: brand,
          retailPrice: "120.00",
          wholesalePrice: "100.00",
          purchasePrice: "50.00",
        })
      ).id;
      const zone = (await success("/zonas", "POST", { description: prefix }))
        .id;
      const client = (
        await success("/clientes", "POST", {
          name: prefix,
          address: "Test 1",
          phone: "TEST",
          email: "test@demo.invalid",
          zoneId: zone,
        })
      ).id;
      const till = (
        await success("/caja", "POST", {
          local: 1,
          fund: "1000.00",
          requestId: randomUUID(),
        })
      ).id;
      const sale = () => ({
        clientId: client,
        local: 1,
        items: [{ productId: product, quantity: 2, discount: "0" }],
        note: "Prueba aislada",
        requestId: randomUUID(),
      });
      const stocks = async () =>
        JSON.stringify(
          (
            await db.execute(
              "SELECT Local,Stock,Stock_Minimo FROM Stock_Producto WHERE Id_Producto=? ORDER BY Local",
              [product],
            )
          )[0],
        );
      const original = await stocks();
      assert.equal((await call("/ventas", "POST", sale())).status, 409);
      await toggle(false);
      assert.equal((await success("/configuracion/stock")).enabled, false);
      assert.equal(
        (
          await call("/configuracion/stock", "PATCH", {
            enabled: true,
            expectedVersion: 0,
          })
        ).status,
        409,
      );
      const draft = sale(),
        wholesale = await success("/ventas", "POST", draft);
      assert.equal(wholesale.stockControlled, false);
      assert.equal((await success("/ventas", "POST", draft)).id, wholesale.id);
      assert.equal(await stocks(), original);
      const retail = await success("/ventas-minoristas", "POST", {
        local: 1,
        tillId: till,
        clientId: null,
        items: [{ productId: product, quantity: 2, discount: "0" }],
        payments: [{ method: "efectivo", amount: "240.00", reference: "" }],
        note: "",
        requestId: randomUUID(),
      });
      assert.equal(await stocks(), original);
      // Sin fila de stock tampoco se exige una existencia artificial.
      await db.execute(
        "DELETE FROM Stock_Producto WHERE Id_Producto=? AND Local=3",
        [product],
      );
      await success("/ventas", "POST", { ...sale(), local: 3 });
      assert.equal(
        (
          await db.execute(
            "SELECT COUNT(*) AS n FROM Stock_Producto WHERE Id_Producto=? AND Local=3",
            [product],
          )
        )[0][0].n,
        0,
      );
      assert.equal(
        (
          await call("/stock/movimientos", "POST", {
            productId: product,
            local: 1,
            type: "ingreso",
            quantity: 5,
            reason: "Bloqueado",
            requestId: randomUUID(),
          })
        ).status,
        409,
      );
      const whDoc = await success("/ventas/" + wholesale.id),
        rtDoc = await success("/ventas-minoristas/" + retail.id);
      const refund = (kind, id, detail, refunds = []) => ({
        kind,
        saleId: id,
        items: [{ detailId: detail, quantity: 1, restock: true }],
        reason: "Prueba devolución",
        refunds,
        ...(refunds.length ? { tillId: till } : {}),
        requestId: randomUUID(),
      });
      await success(
        "/notas-credito",
        "POST",
        refund("wholesale", wholesale.id, whDoc.items[0].detailId),
      );
      await toggle(true);
      assert.equal((await success("/ventas", "POST", draft)).id, wholesale.id);
      assert.equal(
        (
          await db.execute(
            "SELECT Stock FROM Stock_Producto WHERE Id_Producto=? AND Local=1",
            [product],
          )
        )[0][0].Stock,
        0,
      );
      // Reactivar no permite reponer unidades que nunca se descontaron.
      const credit = await success(
        "/notas-credito",
        "POST",
        refund("retail", retail.id, rtDoc.items[0].detailId, [
          { method: "efectivo", amount: "120.00", reference: "" },
        ]),
      );
      assert.equal(
        (await success("/notas-credito/" + credit.id)).items[0].restock,
        0,
      );
      assert.equal(
        (
          await db.execute(
            "SELECT Stock FROM Stock_Producto WHERE Id_Producto=? AND Local=1",
            [product],
          )
        )[0][0].Stock,
        0,
      );
      assert.equal((await call("/ventas", "POST", sale())).status, 409);
      // Las ventas antiguas que sí movieron stock siguen devolviendo normalmente.
      await db.execute(
        "UPDATE Stock_Producto SET Stock=10 WHERE Id_Producto=? AND Local=1",
        [product],
      );
      const tracked = await success("/ventas", "POST", sale());
      assert.equal(tracked.stockControlled, true);
      await db.execute("DELETE FROM operacion_stock WHERE remito_id=?", [
        tracked.id,
      ]); // Venta histórica anterior a la política.
      const doc = await success("/ventas/" + tracked.id);
      await success(
        "/notas-credito",
        "POST",
        refund("wholesale", tracked.id, doc.items[0].detailId),
      );
      assert.equal(
        (
          await db.execute(
            "SELECT Stock FROM Stock_Producto WHERE Id_Producto=? AND Local=1",
            [product],
          )
        )[0][0].Stock,
        9,
      );
      // Corregir una venta sin control actualiza cantidades/importes, nunca stock ficticio.
      await toggle(false);
      const correctionSale = await success("/ventas", "POST", sale());
      const event = (
        await db.execute(
          "SELECT id FROM auditoria_eventos WHERE modulo='ventas' AND registro_id=?",
          [correctionSale.id],
        )
      )[0][0].id;
      await toggle(true);
      await success(
        `/clientes/${client}/movimientos/${event}/correcciones`,
        "POST",
        {
          mode: "modify",
          expectedVersion: 0,
          items: [{ productId: product, quantity: 3 }],
          reason: "Cantidad incorrecta",
          requestId: randomUUID(),
        },
      );
      assert.equal(
        (await success("/ventas/" + correctionSale.id)).items[0].quantity,
        3,
      );
      assert.equal(
        (
          await db.execute(
            "SELECT Stock FROM Stock_Producto WHERE Id_Producto=? AND Local=1",
            [product],
          )
        )[0][0].Stock,
        9,
      );
      await toggle(false);
      // Una corrección minorista con el modo desactivado no modifica existencias.
      const retailOff = await success("/ventas-minoristas", "POST", {
        local: 1,
        tillId: till,
        items: [{ productId: product, quantity: 1 }],
        payments: [{ amount: "120.00", method: "efectivo" }],
        requestId: randomUUID(),
      });
      const stockBeforeRetailCorrection = await stocks();
      const retailChange = {
        version: 0,
        cancel: false,
        reason: "Corregir sin control de stock",
        clientId: null,
        note: "",
        tillId: till,
        items: [{ productId: product, quantity: 2 }],
        payments: [{ amount: "240.00", method: "efectivo" }],
        requestId: randomUUID(),
      };
      const retailPreview = await success(
        `/ventas-minoristas/${retailOff.id}/correcciones/preview`,
        "POST",
        retailChange,
      );
      assert.deepEqual(retailPreview.stock, []);
      await success(`/ventas-minoristas/${retailOff.id}/correcciones`, "POST", {
        ...retailChange,
        previewToken: retailPreview.previewToken,
      });
      assert.equal(await stocks(), stockBeforeRetailCorrection);
      await toggle(true);
      const retailCancel = {
        version: 1,
        cancel: true,
        reason: "Anular una venta que no descontó stock",
        tillId: till,
        requestId: randomUUID(),
      };
      const retailCancelPreview = await success(
        `/ventas-minoristas/${retailOff.id}/correcciones/preview`,
        "POST",
        retailCancel,
      );
      assert.deepEqual(retailCancelPreview.stock, []);
      await success(`/ventas-minoristas/${retailOff.id}/correcciones`, "POST", {
        ...retailCancel,
        previewToken: retailCancelPreview.previewToken,
      });
      assert.equal(await stocks(), stockBeforeRetailCorrection);
      // Cambiar solo una nota con el control apagado conserva el seguimiento original.
      const trackedNote = await success("/ventas-minoristas", "POST", {
        local: 1,
        tillId: till,
        items: [{ productId: product, quantity: 1 }],
        payments: [{ amount: "120.00", method: "efectivo" }],
        requestId: randomUUID(),
      });
      await toggle(false);
      const noteOnly = {
        version: 0,
        cancel: false,
        reason: "Aclarar la observación",
        clientId: null,
        note: "Observación aclarada",
        tillId: null,
        items: [{ productId: product, quantity: 1 }],
        payments: [{ amount: "120.00", method: "efectivo" }],
        requestId: randomUUID(),
      };
      const notePreview = await success(
        `/ventas-minoristas/${trackedNote.id}/correcciones/preview`,
        "POST",
        noteOnly,
      );
      assert.deepEqual(notePreview.cash, []);
      assert.deepEqual(notePreview.stock, []);
      await success(
        `/ventas-minoristas/${trackedNote.id}/correcciones`,
        "POST",
        { ...noteOnly, previewToken: notePreview.previewToken },
      );
      const [tracking] = await db.execute(
        "SELECT controla FROM operacion_stock WHERE minorista_id=?",
        [trackedNote.id],
      );
      assert.equal(tracking[0].controla, 1);
      await toggle(true);
      const trackedCancel = {
        version: 1,
        cancel: true,
        reason: "Anular conservando las unidades originales",
        tillId: till,
        requestId: randomUUID(),
      };
      const trackedPreview = await success(
        `/ventas-minoristas/${trackedNote.id}/correcciones/preview`,
        "POST",
        trackedCancel,
      );
      assert.equal(trackedPreview.stock[0].delta, 1);
      await success(
        `/ventas-minoristas/${trackedNote.id}/correcciones`,
        "POST",
        { ...trackedCancel, previewToken: trackedPreview.previewToken },
      );
      assert.equal(await stocks(), stockBeforeRetailCorrection);
      await toggle(false);
      const controlledAgain = await toggle(true);
      const version = controlledAgain.version;
      const concurrent = await Promise.all([
        call("/configuracion/stock", "PATCH", {
          enabled: false,
          expectedVersion: version,
        }),
        call("/configuracion/stock", "PATCH", {
          enabled: false,
          expectedVersion: version,
        }),
      ]);
      assert.deepEqual(concurrent.map((r) => r.status).sort(), [200, 409]);
      const prior = await success("/configuracion/stock");
      const pool = app.get(DatabaseService).pool;
      const originalGet = pool.getConnection;
      pool.getConnection = async function () {
        const c = await originalGet.call(this),
          execute = c.execute,
          release = c.release;
        c.execute = async function (sql, params) {
          if (
            typeof sql === "string" &&
            sql.includes("INSERT INTO auditoria_eventos")
          )
            throw Error("Fallo de auditoría simulado");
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
          (
            await call("/configuracion/stock", "PATCH", {
              enabled: !prior.enabled,
              expectedVersion: prior.version,
            })
          ).status,
          500,
        );
      } finally {
        pool.getConnection = originalGet;
      }
      assert.deepEqual(await success("/configuracion/stock"), prior);
      const [events] = await db.execute(
        "SELECT detalle FROM auditoria_eventos WHERE modulo='configuracion'",
      );
      assert.ok(events.length >= 6);
    } finally {
      await app?.close();
      await db.end();
    }
  },
);
