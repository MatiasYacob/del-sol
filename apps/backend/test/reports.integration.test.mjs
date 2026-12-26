// #==========# CONSOLIDACIÓN REAL, PRECISIÓN Y PERMISOS SIN ESCRITURAS #==========#
import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import * as argon2 from "argon2";
import ExcelJS from "exceljs";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "../dist/app.module.js";
import { DatabaseService } from "../dist/database/database.service.js";
import { AuthService } from "../dist/auth/auth.service.js";
import { SalesService } from "../dist/sales/sales.service.js";
import { CommerceService } from "../dist/sales/commerce.service.js";
import { SuppliersRepository } from "../dist/suppliers/suppliers.repository.js";
import {
  supplierInput,
  supplierFinancial,
  supplierToday,
} from "../dist/suppliers/suppliers.validation.js";
import { PurchasesRepository } from "../dist/purchases/purchases.repository.js";
import {
  orderInput,
  receiptInput,
} from "../dist/purchases/purchases.validation.js";
import { ReportsService } from "../dist/reports/reports.service.js";
import { ReportsRepository } from "../dist/reports/reports.repository.js";
import { reportQuery } from "../dist/reports/reports.validation.js";
import "./test-env.mjs";
test(
  "reportes: ventas, fechas, devoluciones, rankings, FIFO, stock, compras y Excel completo",
  { timeout: 90000 },
  async () => {
    const app = await NestFactory.create(AppModule, { logger: false });
    app.setGlobalPrefix("api");
    await app.listen(0, "127.0.0.1");
    const db = app.get(DatabaseService).pool,
      reports = app.get(ReportsService),
      prefix = "rep_" + randomBytes(4).toString("hex"),
      users = [],
      products = [],
      suppliers = [];
    let brand, zone, client, order;
    try {
      const [roles] = await db.query(
        "SELECT Id,`Descripción` AS name FROM Rol",
      );
      const password = randomBytes(20).toString("hex"),
        hash = await argon2.hash(password);
      for (const role of [
        "Administrador del sistema",
        "Administrativo general",
        "Administrativo de ventas",
      ]) {
        const [u] = await db.execute(
          "INSERT INTO Usuario(Nombre,`Contraseña`,Id_Rol) VALUES (?,?,?)",
          [prefix + users.length, hash, roles.find((r) => r.name === role).Id],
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
      for (let i = 0; i < 2; i++) {
        const [p] = await db.execute(
          "INSERT INTO Produto(`Código`,Nombre,Id_Marca,Precio_Minorista,Precio_Mayorista) VALUES (?,?,?,?,?)",
          [prefix + i, prefix + i, brand, "10.25", "10.25"],
        );
        products.push(p.insertId);
        await db.execute(
          "INSERT INTO producto_estado(producto_id) VALUES (?)",
          [p.insertId],
        );
        await db.execute(
          "INSERT INTO Stock_Producto(Id_Producto,Stock,Stock_Minimo,Local) VALUES (?,?,3,1)",
          [p.insertId, i === 0 ? 50 : 0],
        );
      }
      const [z] = await db.execute(
        "INSERT INTO Zona(`Descripción`) VALUES (?)",
        [prefix],
      );
      zone = z.insertId;
      const [cl] = await db.execute(
        "INSERT INTO Cliente(Nombre,`Dirección`,`Teléfono`,Mail,Id_Zona) VALUES (?,?,?,?,?)",
        [prefix, "Test", "Test", "test@demo.invalid", zone],
      );
      client = cl.insertId;
      await db.execute(
        "INSERT INTO Cuenta_Cte(ID_Cliente,Saldo) VALUES (?,0)",
        [client],
      );
      const actor = String(users[0]),
        sales = app.get(SalesService),
        commerce = app.get(CommerceService);
      const sale = await sales.create(actor, {
        clientId: client,
        local: 1,
        items: [{ productId: products[0], quantity: 3, discount: "0.00" }],
        note: "Test",
        requestId: randomUUID(),
      });
      const till = await commerce.openTill(actor, {
        local: 1,
        fund: "0.00",
        note: "Test",
        requestId: randomUUID(),
      });
      const retail = await commerce.createRetail(actor, {
        clientId: client,
        local: 1,
        tillId: till.id,
        items: [{ productId: products[0], quantity: 1, discount: "0.00" }],
        payments: [{ amount: "10.25", method: "efectivo", reference: "" }],
        note: "Test",
        requestId: randomUUID(),
      });
      const original = await commerce.document("wholesale", sale.id);
      const credit = await commerce.createReturn(actor, {
        kind: "wholesale",
        saleId: sale.id,
        items: [
          { detailId: original.items[0].detailId, quantity: 1, restock: false },
        ],
        reason: "Prueba",
        refunds: [],
        requestId: randomUUID(),
      });
      await db.execute(
        "UPDATE remito_operacion SET fecha_ms=? WHERE remito_id=?",
        [Date.parse("2020-01-01T02:59:59Z"), sale.id],
      );
      await db.execute(
        "UPDATE Venta_Minorista SET Fecha='2020-01-01 03:00:00' WHERE Id=?",
        [retail.id],
      );
      await db.execute(
        "UPDATE Nota_Credito SET Fecha='2020-01-02 02:59:59' WHERE Id=?",
        [credit.id],
      );
      const providers = app.get(SuppliersRepository);
      for (let i = 0; i < 2; i++)
        suppliers.push(
          (
            await providers.save(
              actor,
              supplierInput({
                name: prefix + " proveedor " + i,
                address: "Test",
              }),
            )
          ).id,
        );
      const date = (offset) => {
        const d = new Date(supplierToday() + "T12:00:00Z");
        d.setUTCDate(d.getUTCDate() + offset);
        return d.toISOString().slice(0, 10);
      };
      await providers.financial(
        actor,
        suppliers[0],
        supplierFinancial(
          {
            number: "F1",
            amount: "500.00",
            date: date(-40),
            dueDate: date(-10),
            requestId: randomUUID(),
          },
          "invoice",
        ),
      );
      await providers.financial(
        actor,
        suppliers[0],
        supplierFinancial(
          {
            number: "F2",
            amount: "600.00",
            date: date(-2),
            dueDate: date(10),
            requestId: randomUUID(),
          },
          "invoice",
        ),
      );
      for (let i = 0; i < 2; i++)
        await providers.financial(
          actor,
          suppliers[i],
          supplierFinancial(
            {
              number: "N1",
              amount: i === 0 ? "200.00" : "100.00",
              date: date(0),
              reason: "Test",
              invoiceId: null,
              requestId: randomUUID(),
            },
            "credit",
          ),
        );
      const purchases = app.get(PurchasesRepository);
      order = (
        await purchases.save(
          actor,
          orderInput({
            number: Math.floor(Math.random() * 1000000000) + 1,
            supplierId: suppliers[0],
            date: date(-1),
            items: [{ productId: products[0], quantity: 10 }],
            requestId: randomUUID(),
          }),
        )
      ).id;
      const od = await purchases.get(order);
      await purchases.receive(
        actor,
        order,
        receiptInput({
          local: 2,
          date: date(0),
          reference: prefix,
          note: "Test",
          items: [{ detailId: od.items[0].id, quantity: 4 }],
          requestId: randomUUID(),
        }),
      );
      const snapshot = async () => {
        const [stock] = await db.query(
          "SELECT * FROM Stock_Producto WHERE Id_Producto IN (?,?) ORDER BY Id",
          [...products],
        );
        const [balance] = await db.execute(
          "SELECT * FROM Cuenta_Cte WHERE ID_Cliente=?",
          [client],
        );
        const [cash] = await db.execute(
          "SELECT * FROM Movimiento_Caja WHERE Id_Usuario=? ORDER BY Id",
          [users[0]],
        );
        const [debt] = await db.query(
          "SELECT * FROM Cuenta_Con_Proveedor WHERE Id_Proveedor IN (?,?) ORDER BY Id",
          suppliers,
        );
        return JSON.stringify({ stock, balance, cash, debt });
      };
      const before = await snapshot();
      const result = (kind, q = {}) =>
        reports.data(
          actor,
          kind,
          reportQuery(kind, { search: prefix, all: "true", ...q }),
        );
      const salesReport = await result("ventas", {
        from: "2020-01-01",
        to: "2020-01-01",
      });
      assert.equal(salesReport.total, 2);
      assert.equal(
        salesReport.summary.find((s) => s.label === "Ventas").value,
        "10.25",
      );
      assert.equal(
        salesReport.summary.find((s) => s.label === "Devoluciones").value,
        "10.25",
      );
      assert.equal(
        salesReport.summary.find((s) => s.label === "Neto del período").value,
        "0.00",
      );
      const allSales = await result("ventas", {
        from: "2019-12-31",
        to: "2020-01-02",
      });
      assert.equal(allSales.total, 3);
      assert.equal(
        allSales.summary.find((s) => s.label === "Neto del período").value,
        "30.75",
      );
      const paged = await reports.data(
        actor,
        "ventas",
        reportQuery("ventas", {
          search: prefix,
          from: "2019-12-31",
          to: "2020-01-02",
          pageSize: 1,
        }),
      );
      assert.equal(paged.items.length, 1);
      assert.equal(paged.total, 3);
      assert.deepEqual(paged.charts, allSales.charts);
      assert.equal(
        paged.summary.find((s) => s.label === "Neto del período").value,
        "30.75",
      );
      const excel = await reports.excel(
        actor,
        "ventas",
        reportQuery("ventas", {
          search: prefix,
          from: "2019-12-31",
          to: "2020-01-02",
          pageSize: 1,
        }),
      );
      const book = new ExcelJS.Workbook();
      await book.xlsx.load(excel);
      assert.equal(book.worksheets[0].rowCount, 8);
      const ranking = await result("productos", {
        from: "2020-01-01",
        to: "2020-01-01",
      });
      assert.equal(ranking.total, 1);
      assert.equal(ranking.items[0].sold, "1");
      assert.equal(ranking.items[0].returned, "1");
      assert.equal(ranking.items[0].net, "0");
      const none = await result("productos", {
        from: "2020-01-01",
        to: "2020-01-01",
        ranking: "none",
      });
      assert.equal(none.total, 1);
      assert.equal(none.items[0].productId, products[1]);
      const debt = await result("deudas-clientes", {
        state: "overdue",
        zone: prefix,
      });
      assert.equal(debt.total, 1);
      assert.equal(debt.items[0].overdue, "20.50");
      assert.equal(debt.items[0].balance, "20.50");
      const pd = await result("deudas-proveedores");
      assert.equal(
        pd.summary.find((s) => s.label === "Deuda actual").value,
        "900.00",
      );
      assert.equal(
        pd.summary.find((s) => s.label === "Saldo a favor").value,
        "100.00",
      );
      assert.equal(
        pd.summary.find((s) => s.label === "Deuda vencida").value,
        "300.00",
      );
      const stock = await result("stock", { local: 1 });
      assert.equal(stock.total, 2);
      const out = await result("stock", { state: "out" });
      assert.ok(out.items.some((r) => r.productId === products[1]));
      const po = await result("compras");
      assert.equal(po.total, 1);
      assert.equal(po.items[0].pending, "6");
      assert.equal(po.items[0].received, "4");
      assert.equal(po.items[0].state, "Parcial");
      assert.equal(before, await snapshot());
      const base = (await app.getUrl()) + "/api";
      const token = await app.get(AuthService).login(prefix + "2", password);
      assert.equal((await fetch(base + "/reportes/ventas")).status, 401);
      for (const suffix of [
        "/reportes/deudas-proveedores",
        "/reportes/deudas-proveedores/excel",
        "/reportes/compras",
      ])
        assert.equal(
          (
            await fetch(base + suffix, {
              headers: { Cookie: `del_sol_session=${token}` },
            })
          ).status,
          403,
        );
      assert.equal(
        (
          await fetch(base + "/reportes/ventas", {
            headers: { Cookie: `del_sol_session=${token}` },
          })
        ).status,
        200,
      );
      const empty = await result("ventas", { search: "' OR 1=1 --" });
      assert.equal(empty.total, 0);
      const repo = app.get(ReportsRepository);
      await assert.rejects(
        () =>
          repo.rows({ query: async () => [Array(20001).fill({})] }, "SELECT 1"),
        /20.000/,
      );
    } finally {
      try {
        if (order) {
          await db.execute(
            "DELETE FROM Recepcion_Compra_Detalle WHERE Id_Orden_Compra=?",
            [order],
          );
          await db.execute(
            "DELETE FROM Recepcion_Compra WHERE Id_Orden_Compra=?",
            [order],
          );
          await db.execute(
            "DELETE FROM Orden_Compra_Detalle WHERE Id_Orden_Compra=?",
            [order],
          );
          await db.execute("DELETE FROM orden_compra_estado WHERE orden_id=?", [
            order,
          ]);
          await db.execute("DELETE FROM Orden_Compra WHERE Id=?", [order]);
        }
        for (const id of users) {
          await db.execute("DELETE FROM Movimiento_Caja WHERE Id_Usuario=?", [
            id,
          ]);
          await db.execute("DELETE FROM Reintegro_Cliente WHERE Id_Usuario=?", [
            id,
          ]);
          await db.execute(
            "DELETE d FROM Detalle_Nota_Credito d JOIN Nota_Credito n ON n.Id=d.Id_Nota_Credito WHERE n.Id_Usuario=?",
            [id],
          );
          await db.execute("DELETE FROM Nota_Credito WHERE Id_Usuario=?", [id]);
          await db.execute("DELETE FROM Cobro_Minorista WHERE Id_Usuario=?", [
            id,
          ]);
          await db.execute(
            "DELETE os FROM operacion_stock os JOIN Venta_Minorista v ON v.Id=os.minorista_id WHERE v.Id_Usuario=?",
            [id],
          );
          await db.execute(
            "DELETE d FROM Detalle_Venta_Minorista d JOIN Venta_Minorista v ON v.Id=d.Id_Venta_Minorista WHERE v.Id_Usuario=?",
            [id],
          );
          await db.execute("DELETE FROM Venta_Minorista WHERE Id_Usuario=?", [
            id,
          ]);
          await db.execute(
            "DELETE os FROM operacion_stock os JOIN Remito r ON r.Id=os.remito_id WHERE r.Id_Usuario=?",
            [id],
          );
          await db.execute(
            "DELETE d FROM Detalle_Remito d JOIN Remito r ON r.Id=d.Id_Remito WHERE r.Id_Usuario=?",
            [id],
          );
          await db.execute("DELETE FROM remito_operacion WHERE actor_id=?", [
            id,
          ]);
          await db.execute("DELETE FROM Remito WHERE Id_Usuario=?", [id]);
          await db.execute("DELETE FROM Caja_Turno WHERE Id_Usuario=?", [id]);
        }
        for (const id of suppliers) {
          await db.execute(
            "DELETE ap FROM Aplicacion_Cuenta_Proveedor ap JOIN Factura f ON f.Id=ap.Id_Factura WHERE f.Id_Proveedor=?",
            [id],
          );
          await db.execute(
            "DELETE FROM Nota_Credito_Proveedor WHERE Id_Proveedor=?",
            [id],
          );
          await db.execute("DELETE FROM Factura WHERE Id_Proveedor=?", [id]);
          await db.execute(
            "DELETE FROM Cuenta_Con_Proveedor WHERE Id_Proveedor=?",
            [id],
          );
          await db.execute(
            "DELETE FROM proveedor_estado WHERE proveedor_id=?",
            [id],
          );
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
        if (client) {
          await db.execute("DELETE FROM Cuenta_Cte WHERE ID_Cliente=?", [
            client,
          ]);
          await db.execute("DELETE FROM Cliente WHERE id=?", [client]);
        }
        if (zone) await db.execute("DELETE FROM Zona WHERE Id=?", [zone]);
        for (const id of products) {
          await db.execute("DELETE FROM Stock_Producto WHERE Id_Producto=?", [
            id,
          ]);
          await db.execute("DELETE FROM producto_estado WHERE producto_id=?", [
            id,
          ]);
          await db.execute("DELETE FROM Produto WHERE Id=?", [id]);
        }
        if (brand) await db.execute("DELETE FROM Marca WHERE Id=?", [brand]);
      } finally {
        await app.close();
      }
    }
  },
);
