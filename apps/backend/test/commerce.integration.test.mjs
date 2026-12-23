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
  "comercio completo: minoristas, descuentos, devoluciones, caja, cierres y cobros mayoristas",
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
    const prefix = "com_" + randomBytes(5).toString("hex"),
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
      await db.execute("UPDATE Produto SET Precio_Minorista=? WHERE Id=?", [
        "120.35",
        product,
      ]);
      const post = async (path, body, h = headers[0]) => {
        const response = await call(path, "POST", body, h),
          data = await response.json();
        assert.equal(response.status, 201, JSON.stringify(data));
        return data;
      };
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
      const ownTill = async (h = headers[0]) =>
        (
          await (
            await call("/caja/propias?state=open", undefined, undefined, h)
          ).json()
        ).items[0].id;
      const till0 = await ownTill(),
        till2 = await ownTill(headers[2]);
      assert.equal(
        (await call(`/caja/${till0}`, "GET", undefined, headers[2])).status,
        403,
      );
      assert.equal(
        (
          await call(
            `/caja/${till0}/cerrar`,
            "POST",
            { declared: "10000.00", requestId: randomUUID() },
            headers[2],
          )
        ).status,
        404,
      );
      const retailBody = {
        local: 1,
        tillId: till2,
        items: [{ productId: product, quantity: 2, discount: "10.00" }],
        payments: [
          { amount: "100.00", method: "efectivo" },
          { amount: "116.63", method: "transferencia" },
        ],
        note: prefix,
        requestId: randomUUID(),
      };
      assert.equal(
        (await call("/ventas-minoristas", "POST", retailBody, headers[3]))
          .status,
        403,
      );
      assert.equal(
        (
          await call("/ventas-minoristas", "POST", retailBody, {
            ...headers[2],
            "X-CSRF-Token": "",
          })
        ).status,
        403,
      );
      const retail = await post("/ventas-minoristas", retailBody, headers[2]);
      assert.equal(
        retail.remittanceNumber,
        `MIN-${String(retail.id).padStart(8, "0")}`,
      );
      assert.equal(retail.amount, "216.63");
      assert.equal(retail.discount, "24.07");
      assert.equal(await stock(), 18);
      assert.equal((await detail()).balance, "1000.00");
      assert.equal(
        (await post("/ventas-minoristas", retailBody, headers[2])).replayed,
        true,
      );
      assert.equal(await stock(), 18);
      assert.equal(
        (
          await call(
            "/ventas-minoristas",
            "POST",
            {
              ...retailBody,
              payments: [{ amount: "1.00", method: "efectivo" }],
              requestId: randomUUID(),
            },
            headers[2],
          )
        ).status,
        409,
      );
      assert.equal(
        (
          await call(
            "/ventas-minoristas",
            "POST",
            {
              ...retailBody,
              items: [{ productId: product, quantity: 1, discount: "100.00" }],
              requestId: randomUUID(),
            },
            headers[2],
          )
        ).status,
        400,
      );
      const retailDoc = await (
        await call(`/ventas-minoristas/${retail.id}`)
      ).json();
      assert.equal(retailDoc.items[0].unitPrice, "120.35");
      assert.equal(retailDoc.clientName, "Consumidor final");
      assert.equal(retailDoc.number, retail.remittanceNumber);
      assert.equal(retailDoc.documentType, "remito_minorista");
      const searchRemittance = await (
        await call("/ventas-minoristas?search=" + retail.remittanceNumber)
      ).json();
      assert.equal(searchRemittance.total, 1);
      assert.equal(
        searchRemittance.items[0].remittanceNumber,
        retail.remittanceNumber,
      );
      assert.equal(
        (await post("/ventas-minoristas", retailBody, headers[2]))
          .remittanceNumber,
        retail.remittanceNumber,
      );
      await db.execute("UPDATE Produto SET Precio_Minorista=? WHERE Id=?", [
        "150.00",
        product,
      ]);
      assert.equal(
        (await (await call(`/ventas-minoristas/${retail.id}`)).json()).items[0]
          .unitPrice,
        "120.35",
      );
      const firstReturn = {
        kind: "retail",
        saleId: retail.id,
        items: [
          {
            detailId: retailDoc.items[0].detailId,
            quantity: 1,
            restock: false,
          },
        ],
        reason: prefix,
        refunds: [{ amount: "108.31", method: "efectivo" }],
        tillId: till2,
        requestId: randomUUID(),
      };
      const note1 = await post("/notas-credito", firstReturn, headers[2]);
      assert.equal(note1.amount, "108.31");
      assert.equal(note1.applied, "0.00");
      assert.equal(await stock(), 18);
      assert.equal(
        (await post("/notas-credito", firstReturn, headers[2])).replayed,
        true,
      );
      const second = {
        ...firstReturn,
        items: [{ ...firstReturn.items[0], restock: true }],
        refunds: [{ amount: "108.32", method: "efectivo" }],
        requestId: randomUUID(),
      };
      const races = await Promise.all([
        call("/notas-credito", "POST", second, headers[2]),
        call(
          "/notas-credito",
          "POST",
          { ...second, requestId: randomUUID() },
          headers[2],
        ),
      ]);
      assert.equal(races.filter((r) => r.status === 201).length, 1);
      assert.equal(races.filter((r) => r.status === 409).length, 1);
      assert.equal(await stock(), 19);
      const planilla = await (
        await call(
          `/ventas-minoristas?search=${prefix}&local=1&user=${users[2]}`,
        )
      ).json();
      assert.equal(planilla.total, 0); // consumidor final no coincide con el nombre del producto
      const byUser = await (
        await call(`/ventas-minoristas?local=1&user=${users[2]}`)
      ).json();
      assert.equal(
        byUser.items.find((row) => row.id === retail.id).returnedAmount,
        "216.63",
      );
      const wholesale = await post("/ventas", {
        clientId: client,
        local: 1,
        items: [{ productId: product, quantity: 3, discount: "5.00" }],
        requestId: randomUUID(),
      });
      assert.equal(wholesale.amount, "285.71");
      assert.equal((await detail()).balance, "1285.71");
      const wholesaleDoc = await (await call(`/ventas/${wholesale.id}`)).json();
      assert.equal(wholesaleDoc.pendingAmount, "285.71");
      assert.equal(wholesaleDoc.discount, "15.04");
      const sourceDetail = wholesaleDoc.items[0].detailId;
      const returnWhole = {
        kind: "wholesale",
        saleId: wholesale.id,
        items: [{ detailId: sourceDetail, quantity: 1, restock: true }],
        reason: prefix,
        refunds: [],
        requestId: randomUUID(),
      };
      const note2 = await post("/notas-credito", returnWhole);
      assert.equal(note2.applied, "95.23");
      assert.equal(note2.refund, "0.00");
      assert.equal((await detail()).balance, "1190.48");
      assert.equal((await detail()).overdueBalance, "1000.00");
      assert.equal((await detail()).nextDueAmount, "190.48");
      await post(`/clientes/${client}/pagos`, {
        amount: "1100.00",
        method: "efectivo",
        tillId: till0,
        requestId: randomUUID(),
      });
      const mixed = await post("/notas-credito", {
        ...returnWhole,
        refunds: [{ amount: "4.76", method: "efectivo" }],
        tillId: till0,
        requestId: randomUUID(),
      });
      assert.equal(mixed.applied, "90.48");
      assert.equal(mixed.refund, "4.76");
      assert.equal((await detail()).balance, "0.00");
      assert.equal((await detail()).overdueBalance, "0.00");
      const beforeClose = await (await call(`/caja/${till0}`)).json();
      const closeBody = {
        declared: beforeClose.summary.expectedCash,
        note: "Cierre de prueba",
        requestId: randomUUID(),
      };
      await post(`/caja/${till0}/cerrar`, closeBody);
      assert.equal(
        (await post(`/caja/${till0}/cerrar`, closeBody)).replayed,
        true,
      );
      const frozen = await (await call(`/caja/${till0}`)).json();
      assert.equal(frozen.difference, "0.00");
      const lastReturn = {
        ...returnWhole,
        refunds: [{ amount: "95.24", method: "efectivo" }],
        tillId: till0,
        requestId: randomUUID(),
      };
      assert.equal(
        (await call("/notas-credito", "POST", lastReturn)).status,
        409,
      );
      assert.equal(await stock(), 18);
      const reopened = await post("/caja", {
        local: 1,
        fund: beforeClose.summary.expectedCash,
        requestId: randomUUID(),
      });
      await post("/notas-credito", { ...lastReturn, tillId: reopened.id });
      assert.equal(await stock(), 19);
      assert.equal((await detail()).balance, "0.00");
      const afterFrozen = await (await call(`/caja/${till0}`)).json();
      assert.deepEqual(afterFrozen.summary, frozen.summary);
      const [header] = await db.execute(
        "SELECT id FROM auditoria_eventos WHERE modulo='ventas' AND registro_id=? AND actor_id=?",
        [wholesale.id, users[0]],
      );
      assert.equal(
        (
          await call(
            `/clientes/${client}/movimientos/${header[0].id}/correcciones`,
            "POST",
            {
              mode: "cancel",
              expectedVersion: 0,
              reason: "Prueba",
              requestId: randomUUID(),
            },
          )
        ).status,
        409,
      );
      // Venta mayorista y cobro se confirman juntos y no duplican el ingreso.
      const paidBody = {
        clientId: client,
        local: 1,
        tillId: reopened.id,
        items: [{ productId: product, quantity: 1 }],
        payments: [{ amount: "100.25", method: "efectivo" }],
        requestId: randomUUID(),
      };
      const paidSale = await post("/ventas", paidBody);
      assert.equal(paidSale.balance, "0.00");
      assert.equal((await detail()).balance, "0.00");
      assert.equal((await post("/ventas", paidBody)).replayed, true);
      const box = await (await call(`/caja/${reopened.id}`)).json();
      await post(`/caja/${reopened.id}/cerrar`, {
        declared: box.summary.expectedCash,
        requestId: randomUUID(),
      });
      const closedBox = await (await call(`/caja/${reopened.id}`)).json();
      const newBox = await post("/caja", {
        local: 1,
        fund: box.summary.expectedCash,
        requestId: randomUUID(),
      });
      const movements = await (
        await call(`/clientes/${client}/movimientos?action=pagar&pageSize=50`)
      ).json();
      const target = movements.items.find(
        (row) => row.detail.after.reference === `Remito ${paidSale.number}`,
      );
      await post(`/clientes/${client}/movimientos/${target.id}/correcciones`, {
        mode: "modify",
        expectedVersion: 0,
        reason: "Corrección después del cierre",
        amount: "50.25",
        tillId: newBox.id,
        requestId: randomUUID(),
      });
      assert.equal((await detail()).balance, "50.00");
      assert.deepEqual(
        (await (await call(`/caja/${reopened.id}`)).json()).summary,
        closedBox.summary,
      );
      const currentBox = await (await call(`/caja/${newBox.id}`)).json();
      assert.equal(
        currentBox.summary.methods.find((row) => row.method === "efectivo")
          .expense,
        "50.00",
      );
      const noteDocument = await (
        await call(`/notas-credito/${note1.id}`)
      ).json();
      assert.equal(noteDocument.items[0].unitPrice, "120.35");
      assert.equal(noteDocument.amount, "108.31");
      // Error de auditoría: no queda venta, cobro, stock ni caja a medias.
      const [cashCountBefore] = await db.execute(
        "SELECT COUNT(*) AS total FROM Movimiento_Caja WHERE Id_Usuario=?",
        [users[2]],
      );
      const [retailCountBefore] = await db.execute(
        "SELECT COUNT(*) AS total FROM Venta_Minorista WHERE Id_Usuario=?",
        [users[2]],
      );
      const priorStock = await stock(),
        pool = app.get(DatabaseService).pool,
        originalGet = pool.getConnection.bind(pool);
      pool.getConnection = async () => {
        const connection = await originalGet(),
          execute = connection.execute.bind(connection),
          release = connection.release.bind(connection);
        connection.execute = (sql, params) =>
          sql.includes("INSERT INTO auditoria_eventos") &&
          params[1] === "ventas_minoristas"
            ? Promise.reject(new Error("Rollback comercio"))
            : execute(sql, params);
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
            await call(
              "/ventas-minoristas",
              "POST",
              {
                ...retailBody,
                items: [{ productId: product, quantity: 1 }],
                payments: [{ amount: "150.00", method: "efectivo" }],
                requestId: randomUUID(),
              },
              headers[2],
            )
          ).status,
          500,
        );
      } finally {
        pool.getConnection = originalGet;
      }
      assert.equal(await stock(), priorStock);
      const [cashCountAfter] = await db.execute(
        "SELECT COUNT(*) AS total FROM Movimiento_Caja WHERE Id_Usuario=?",
        [users[2]],
      );
      const [retailCountAfter] = await db.execute(
        "SELECT COUNT(*) AS total FROM Venta_Minorista WHERE Id_Usuario=?",
        [users[2]],
      );
      assert.equal(cashCountAfter[0].total, cashCountBefore[0].total);
      assert.equal(retailCountAfter[0].total, retailCountBefore[0].total);
      // La nota se revierte incluso si ya se habían insertado reintegro y movimiento de caja.
      const beforeRefundBox = await (await call(`/caja/${newBox.id}`)).json();
      pool.getConnection = async () => {
        const c = await originalGet(),
          execute = c.execute.bind(c),
          release = c.release.bind(c);
        c.execute = (sql, params) =>
          sql.includes("INSERT INTO auditoria_eventos") &&
          params[1] === "notas_credito"
            ? Promise.reject(new Error("Rollback reintegro"))
            : execute(sql, params);
        c.release = () => {
          c.execute = execute;
          c.release = release;
          release();
        };
        return c;
      };
      try {
        const doc = await (await call(`/ventas/${paidSale.id}`)).json();
        assert.equal(
          (
            await call("/notas-credito", "POST", {
              kind: "wholesale",
              saleId: paidSale.id,
              items: [
                { detailId: doc.items[0].detailId, quantity: 1, restock: true },
              ],
              reason: "Prueba rollback final",
              refunds: [{ amount: "50.25", method: "efectivo" }],
              tillId: newBox.id,
              requestId: randomUUID(),
            })
          ).status,
          500,
        );
      } finally {
        pool.getConnection = originalGet;
      }
      assert.equal(await stock(), priorStock);
      assert.equal((await detail()).balance, "50.00");
      assert.deepEqual(
        (await (await call(`/caja/${newBox.id}`)).json()).summary,
        beforeRefundBox.summary,
      );
    } finally {
      await app?.close();
      for (const id of users) {
        await db.execute("DELETE FROM Movimiento_Caja WHERE Id_Usuario=?", [
          id,
        ]);
        await db.execute("DELETE FROM Caja_Turno WHERE Id_Usuario=?", [id]);
      }
      for (const id of users) {
        const [notes] = await db.execute(
          "SELECT Id FROM Nota_Credito WHERE Id_Usuario=?",
          [id],
        );
        for (const note of notes) {
          await db.execute(
            "DELETE FROM Reintegro_Cliente WHERE Id_Nota_Credito=?",
            [note.Id],
          );
          await db.execute(
            "DELETE FROM Detalle_Nota_Credito WHERE Id_Nota_Credito=?",
            [note.Id],
          );
          await db.execute("DELETE FROM Nota_Credito WHERE Id=?", [note.Id]);
        }
        const [retails] = await db.execute(
          "SELECT Id FROM Venta_Minorista WHERE Id_Usuario=?",
          [id],
        );
        for (const retail of retails) {
          await db.execute(
            "DELETE FROM Cobro_Minorista WHERE Id_Venta_Minorista=?",
            [retail.Id],
          );
          await db.execute(
            "DELETE FROM Detalle_Venta_Minorista WHERE Id_Venta_Minorista=?",
            [retail.Id],
          );
          await db.execute("DELETE FROM Venta_Minorista WHERE Id=?", [
            retail.Id,
          ]);
        }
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
