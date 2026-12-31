// #==========# TRANSACCIONES REALES EN LA BASE AISLADA DE GITHUB ACTIONS #==========#
import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import * as argon2 from "argon2";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "../dist/app.module.js";
import { AuthService } from "../dist/auth/auth.service.js";
import { DatabaseService } from "../dist/database/database.service.js";
import { CommerceService } from "../dist/sales/commerce.service.js";
import { RetailCorrectionsService } from "../dist/sales/retail-corrections.service.js";
import { SALES_SQL, PRODUCT_EVENTS_SQL } from "../dist/reports/reports.sql.js";
import "./test-env.mjs";

test(
  "minoristas: versiones, precios históricos, anulaciones, caja cerrada, devoluciones y rollback",
  { timeout: 90000 },
  async () => {
    const app = await NestFactory.create(AppModule, { logger: false });
    app.setGlobalPrefix("api");
    await app.listen(0, "127.0.0.1");
    const db = app.get(DatabaseService).pool,
      commerce = app.get(CommerceService),
      corrections = app.get(RetailCorrectionsService),
      prefix = "rmc_" + randomBytes(4).toString("hex"),
      password = randomBytes(20).toString("hex"),
      users = [],
      employees = [],
      products = [],
      sales = [];
    let brand;
    const parse = (v) => (typeof v === "string" ? JSON.parse(v) : v);
    try {
      const [roles] = await db.query(
          "SELECT Id,`Descripción` AS name FROM Rol",
        ),
        hash = await argon2.hash(password);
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
      const admin = String(users[0]),
        general = String(users[1]),
        seller = String(users[2]);
      const [b] = await db.execute(
        "INSERT INTO Marca(`Descripción`) VALUES (?)",
        [prefix],
      );
      brand = b.insertId;
      for (const amount of ["100.25", "25.10"]) {
        const [p] = await db.execute(
          "INSERT INTO Produto(`Código`,Nombre,Id_Marca,Precio_Minorista) VALUES (?,?,?,?)",
          [prefix + products.length, prefix + products.length, brand, amount],
        );
        products.push(p.insertId);
        await db.execute(
          "INSERT INTO producto_estado(producto_id) VALUES (?)",
          [p.insertId],
        );
        for (const local of [1, 2, 3])
          await db.execute(
            "INSERT INTO Stock_Producto(Id_Producto,Stock,Stock_Minimo,Local) VALUES (?,20,0,?)",
            [p.insertId, local],
          );
      }
      const stock = async () => {
        const [rows] = await db.execute(
          "SELECT Stock FROM Stock_Producto WHERE Id_Producto IN (?,?) AND Local=1 ORDER BY Id_Producto",
          products,
        );
        return rows.map((r) => r.Stock);
      };
      const counts = async () => {
        const [rows] = await db.execute(
          "SELECT (SELECT COUNT(*) FROM Movimiento_Caja WHERE Id_Usuario=?) AS cash,(SELECT COUNT(*) FROM venta_minorista_correccion WHERE editor_id=?) AS corrections",
          [admin, admin],
        );
        return rows[0];
      };
      let till = await commerce.openTill(admin, {
        local: 1,
        fund: "1000.00",
        requestId: randomUUID(),
      });
      const created = await commerce.createRetail(admin, {
        local: 1,
        tillId: till.id,
        items: [{ productId: products[0], quantity: 2 }],
        payments: [{ amount: "200.50", method: "efectivo" }],
        requestId: randomUUID(),
      });
      sales.push(created.id);
      const id = created.id,
        original = await commerce.document("retail", id),
        unchanged = await counts();
      const [originalCash] = await db.execute(
        "SELECT * FROM Movimiento_Caja WHERE Id_Caja_Turno=? ORDER BY Id",
        [till.id],
      );
      await db.execute(
        "UPDATE Produto SET Precio_Minorista='500.00' WHERE Id=?",
        [products[0]],
      );
      const input = {
        version: 0,
        cancel: false,
        reason: "Cantidad y forma de cobro equivocadas",
        clientId: null,
        note: "Corregida",
        tillId: till.id,
        requestId: randomUUID(),
        items: [
          { productId: products[0], quantity: 1 },
          { productId: products[1], quantity: 2 },
        ],
        payments: [
          { amount: "50.45", method: "efectivo" },
          { amount: "100.00", method: "transferencia" },
        ],
      };
      const preview = await corrections.preview(admin, id, input);
      assert.equal(preview.after.amount, "150.45");
      assert.equal(preview.before.amount, "200.50");
      assert.equal(preview.after.items[0].unitPrice, "100.25");
      assert.deepEqual(await stock(), [18, 20]);
      assert.deepEqual(await counts(), unchanged);
      const token = await app.get(AuthService).login(prefix + 2, password),
        session = await app.get(AuthService).findSession(token);
      const response = await fetch(
        (await app.getUrl()) +
          `/api/ventas-minoristas/${id}/correcciones/preview`,
        {
          method: "POST",
          headers: {
            Cookie: `del_sol_session=${token}`,
            Origin: process.env.FRONTEND_ORIGIN,
            "X-CSRF-Token": session.csrfToken,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(input),
        },
      );
      assert.equal(response.status, 403);
      await assert.rejects(
        () => corrections.preview(seller, id, input),
        /administración/,
      );
      await assert.rejects(
        () => corrections.save(admin, id, input),
        /vista previa/,
      );
      await db.execute(
        "UPDATE Produto SET Precio_Minorista='25.20' WHERE Id=?",
        [products[1]],
      );
      // La vista previa no permite confirmar un precio de catálogo que cambió.
      await assert.rejects(() =>
        corrections.save(admin, id, {
          ...input,
          previewToken: preview.previewToken,
        }),
      );
      await db.execute(
        "UPDATE Produto SET Precio_Minorista='25.10' WHERE Id=?",
        [products[1]],
      );
      const savedBody = { ...input, previewToken: preview.previewToken };
      const saved = await corrections.save(admin, id, savedBody);
      assert.equal(saved.version, 1);
      const afterCounts = await counts();
      assert.equal(
        (await corrections.save(admin, id, savedBody)).replayed,
        true,
      );
      assert.deepEqual(await counts(), afterCounts);
      await assert.rejects(
        () =>
          corrections.save(admin, id, { ...savedBody, reason: "Otro motivo" }),
        /identificador/,
      );
      await assert.rejects(
        () =>
          corrections.preview(general, id, {
            ...input,
            requestId: randomUUID(),
          }),
        /venta cambió/,
      );
      assert.deepEqual(await stock(), [19, 18]);
      const current = await commerce.document("retail", id);
      assert.equal(current.version, 1);
      assert.equal(current.date, original.date);
      assert.equal(current.local, original.local);
      assert.equal(current.payments.length, 2);
      assert.equal(current.amount, "150.45");
      assert.equal(
        current.items.find((l) => l.productId === products[0]).detailId,
        original.items[0].detailId,
      );
      const [cashRows] = await db.execute(
        "SELECT * FROM Movimiento_Caja WHERE Id=?",
        [originalCash[0].Id],
      );
      assert.deepEqual(cashRows, originalCash);
      const history = await corrections.history(id);
      assert.equal(history.items[0].before.amount, "200.50");
      assert.equal(history.items[0].after.amount, "150.45");
      assert.equal(history.items[0].effects.stock.length, 2);
      assert.equal(history.items[0].effects.cash.length, 2);
      // Corrección después del cierre: solo afecta la nueva caja.
      await commerce.closeTill(admin, String(till.id), {
        declared: "1050.45",
        requestId: randomUUID(),
      });
      const [closedBefore] = await db.execute(
        "SELECT Resumen_Cierre FROM Caja_Turno WHERE Id=?",
        [till.id],
      );
      const closedId = till.id;
      till = await commerce.openTill(admin, {
        local: 1,
        fund: "1000.00",
        requestId: randomUUID(),
      });
      const second = {
        ...input,
        version: 1,
        reason: "Quitar producto agregado",
        tillId: till.id,
        requestId: randomUUID(),
        items: [{ productId: products[0], quantity: 1 }],
        payments: [{ amount: "100.25", method: "efectivo" }],
      };
      const secondPreview = await corrections.preview(admin, id, second);
      await corrections.save(admin, id, {
        ...second,
        previewToken: secondPreview.previewToken,
      });
      const [closedAfter] = await db.execute(
        "SELECT Resumen_Cierre FROM Caja_Turno WHERE Id=?",
        [closedId],
      );
      assert.deepEqual(closedAfter, closedBefore);
      assert.deepEqual(await stock(), [19, 20]);
      const cancel = {
        version: 2,
        cancel: true,
        reason: "Venta duplicada",
        tillId: till.id,
        requestId: randomUUID(),
      };
      const cancelPreview = await corrections.preview(admin, id, cancel);
      await corrections.save(admin, id, {
        ...cancel,
        previewToken: cancelPreview.previewToken,
      });
      const annulled = await commerce.document("retail", id);
      assert.equal(annulled.cancelled, true);
      assert.equal(annulled.version, 3);
      assert.deepEqual(annulled.payments, []);
      assert.deepEqual(await stock(), [20, 20]);
      const [header] = await db.execute(
        "SELECT Monto_Total FROM Venta_Minorista WHERE Id=?",
        [id],
      );
      assert.equal(header[0].Monto_Total, "100.25");
      const plan = await commerce.retailList({ search: original.number });
      assert.equal(plan.summary.sales, "0.00");
      assert.equal(plan.items[0].cancelled, 1);
      const [events] = await db.execute(
        `SELECT * FROM (${SALES_SQL}) q WHERE q.mode='retail' AND q.movement='sale' AND q.sourceId=?`,
        [id],
      );
      assert.equal(events.length, 0);
      const [ranking] = await db.execute(
        `SELECT * FROM (${PRODUCT_EVENTS_SQL}) q WHERE q.mode='retail' AND q.productId IN (?,?)`,
        products,
      );
      assert.equal(ranking.length, 0);
      await assert.rejects(
        () =>
          corrections.preview(admin, id, {
            ...cancel,
            version: 3,
            requestId: randomUUID(),
          }),
        /anulada/,
      );
      await assert.rejects(
        () =>
          commerce.createReturn(admin, {
            kind: "retail",
            saleId: id,
            items: [
              {
                detailId: annulled.items[0].detailId,
                quantity: 1,
                restock: true,
              },
            ],
            refunds: [],
            requestId: randomUUID(),
            reason: "No permitida",
          }),
        /anulada/,
      );
      // Después de una devolución no se pueden modificar líneas ni volver a reintegrar la venta completa.
      const makeSale = async () => {
        const sale = await commerce.createRetail(admin, {
          local: 1,
          tillId: till.id,
          items: [{ productId: products[0], quantity: 1 }],
          payments: [{ amount: "500.00", method: "efectivo" }],
          requestId: randomUUID(),
        });
        sales.push(sale.id);
        return sale.id;
      };
      const returnedId = await makeSale(),
        returnedDoc = await commerce.document("retail", returnedId);
      await commerce.createReturn(admin, {
        kind: "retail",
        saleId: returnedId,
        items: [
          {
            detailId: returnedDoc.items[0].detailId,
            quantity: 1,
            restock: true,
          },
        ],
        tillId: till.id,
        refunds: [{ amount: "500.00", method: "efectivo" }],
        requestId: randomUUID(),
        reason: "Devolución real",
      });
      await assert.rejects(
        () =>
          corrections.preview(admin, returnedId, {
            version: 0,
            cancel: true,
            reason: "No permitida",
            requestId: randomUUID(),
            tillId: till.id,
          }),
        /devoluciones/,
      );
      const rollbackId = await makeSale(),
        beforeRollback = await commerce.document("retail", rollbackId),
        stockBefore = await stock(),
        countsBefore = await counts();
      const rollbackBody = {
        version: 0,
        cancel: false,
        reason: "Más unidades",
        clientId: null,
        note: "",
        tillId: till.id,
        requestId: randomUUID(),
        items: [{ productId: products[0], quantity: 2 }],
        payments: [{ amount: "1000.00", method: "efectivo" }],
      };
      const rollbackPreview = await corrections.preview(
          admin,
          rollbackId,
          rollbackBody,
        ),
        originalGet = db.getConnection.bind(db);
      db.getConnection = async () => {
        const c = await originalGet(),
          execute = c.execute.bind(c),
          release = c.release.bind(c);
        c.execute = (sql, params) =>
          sql.includes("INSERT INTO auditoria_eventos") &&
          params[1] === "ventas_minoristas"
            ? Promise.reject(Error("Fallo de auditoría controlado"))
            : execute(sql, params);
        c.release = () => {
          c.execute = execute;
          c.release = release;
          release();
        };
        return c;
      };
      try {
        await assert.rejects(
          () =>
            corrections.save(admin, rollbackId, {
              ...rollbackBody,
              previewToken: rollbackPreview.previewToken,
            }),
          /auditoría controlado/,
        );
      } finally {
        db.getConnection = originalGet;
      }
      assert.deepEqual(
        await commerce.document("retail", rollbackId),
        beforeRollback,
      );
      assert.deepEqual(await stock(), stockBefore);
      assert.deepEqual(await counts(), countsBefore);
      await assert.rejects(
        () =>
          corrections.preview(admin, rollbackId, {
            ...rollbackBody,
            items: [{ productId: products[0], quantity: 30 }],
            payments: [{ amount: "15000.00", method: "efectivo" }],
          }),
        /Stock insuficiente/,
      );
      const empty = await commerce.openTill(general, {
        local: 1,
        fund: "0.00",
        requestId: randomUUID(),
      });
      await assert.rejects(
        () =>
          corrections.preview(general, rollbackId, {
            version: 0,
            cancel: true,
            reason: "Sin efectivo",
            requestId: randomUUID(),
            tillId: empty.id,
          }),
        /efectivo suficiente/,
      );
      // Nota sin cambio económico: no exige caja ni crea movimientos extra.
      const noteOnly = {
        ...rollbackBody,
        reason: "Aclarar observación",
        note: "Nota aclarada",
        tillId: null,
        items: [{ productId: products[0], quantity: 1 }],
        payments: [{ amount: "500.00", method: "efectivo" }],
        requestId: randomUUID(),
      };
      const notePreview = await corrections.preview(
        general,
        rollbackId,
        noteOnly,
      );
      assert.equal(notePreview.cash.length, 0);
      await corrections.save(general, rollbackId, {
        ...noteOnly,
        previewToken: notePreview.previewToken,
      });
      assert.equal(
        (await commerce.document("retail", rollbackId)).note,
        "Nota aclarada",
      );
    } finally {
      // Solo se limpian los identificadores creados por este caso aislado.
      for (const user of users)
        await db.execute("DELETE FROM Movimiento_Caja WHERE Id_Usuario=?", [
          user,
        ]);
      for (const sale of sales) {
        const [notes] = await db.execute(
          "SELECT Id FROM Nota_Credito WHERE Id_Venta_Minorista=?",
          [sale],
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
        await db.execute(
          "DELETE FROM venta_minorista_correccion WHERE venta_id=?",
          [sale],
        );
        await db.execute("DELETE FROM operacion_stock WHERE minorista_id=?", [
          sale,
        ]);
        await db.execute(
          "DELETE FROM Cobro_Minorista WHERE Id_Venta_Minorista=?",
          [sale],
        );
        await db.execute(
          "DELETE FROM Detalle_Venta_Minorista WHERE Id_Venta_Minorista=?",
          [sale],
        );
        await db.execute("DELETE FROM Venta_Minorista WHERE Id=?", [sale]);
      }
      for (const product of products) {
        await db.execute("DELETE FROM Stock_Producto WHERE Id_Producto=?", [
          product,
        ]);
        await db.execute("DELETE FROM producto_estado WHERE producto_id=?", [
          product,
        ]);
        await db.execute("DELETE FROM Produto WHERE Id=?", [product]);
      }
      if (brand) await db.execute("DELETE FROM Marca WHERE Id=?", [brand]);
      for (const user of users) {
        await db.execute("DELETE FROM auditoria_eventos WHERE actor_id=?", [
          user,
        ]);
        await db.execute("DELETE FROM Caja_Turno WHERE Id_Usuario=?", [user]);
        await db.execute("DELETE FROM sesiones WHERE usuario_id=?", [user]);
        await db.execute("DELETE FROM usuario_seguridad WHERE usuario_id=?", [
          user,
        ]);
        await db.execute("DELETE FROM Usuario WHERE Id=?", [user]);
      }
      for (const employee of employees)
        await db.execute("DELETE FROM Empleado WHERE Id=?", [employee]);
      await app.close();
    }
  },
);
