// #==========# RECEPCIONES REALES SIN AFECTAR REGISTROS AJENOS #==========#
import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes, randomInt, randomUUID } from "node:crypto";
import * as argon2 from "argon2";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "../dist/app.module.js";
import { DatabaseService } from "../dist/database/database.service.js";
import { AuthService } from "../dist/auth/auth.service.js";
import { PurchasesRepository } from "../dist/purchases/purchases.repository.js";
import {
  orderInput,
  receiptInput,
  cancelInput,
  invoiceInput,
} from "../dist/purchases/purchases.validation.js";
import "./test-env.mjs";
test(
  "compras: permisos, parciales, concurrencia, factura, idempotencia y rollback",
  { timeout: 90000 },
  async () => {
    const app = await NestFactory.create(AppModule, { logger: false });
    app.setGlobalPrefix("api");
    await app.listen(0, "127.0.0.1");
    const db = app.get(DatabaseService).pool,
      repo = app.get(PurchasesRepository),
      prefix = "buy_" + randomBytes(5).toString("hex"),
      users = [],
      suppliers = [],
      products = [],
      orders = [],
      invoices = [];
    let brand;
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
      for (let i = 0; i < 2; i++) {
        const [s] = await db.execute(
          "INSERT INTO Proveedor(Razon_Social,`Dirección`) VALUES (?,?)",
          [prefix + i, "Test"],
        );
        suppliers.push(s.insertId);
        await db.execute(
          "INSERT INTO proveedor_estado(proveedor_id) VALUES (?)",
          [s.insertId],
        );
        await db.execute(
          "INSERT INTO Cuenta_Con_Proveedor(Id_Proveedor,Monto_total) VALUES (?,0)",
          [s.insertId],
        );
      }
      const [b] = await db.execute(
        "INSERT INTO Marca(`Descripción`) VALUES (?)",
        [prefix],
      );
      brand = b.insertId;
      for (let i = 0; i < 2; i++) {
        const [p] = await db.execute(
          "INSERT INTO Produto(`Código`,Nombre,Id_Marca) VALUES (?,?,?)",
          [prefix + i, prefix, brand],
        );
        products.push(p.insertId);
        await db.execute(
          "INSERT INTO producto_estado(producto_id) VALUES (?)",
          [p.insertId],
        );
      }
      const auth = app.get(AuthService),
        token = await auth.login(prefix + "2", password),
        session = await auth.findSession(token),
        base = (await app.getUrl()) + "/api";
      const headers = {
        Cookie: `del_sol_session=${token}`,
        Origin: process.env.FRONTEND_ORIGIN,
        "X-CSRF-Token": session.csrfToken,
        "Content-Type": "application/json",
      };
      assert.equal((await fetch(base + "/compras", { headers })).status, 403);
      assert.equal((await fetch(base + "/compras")).status, 401);
      const adminToken = await auth.login(prefix + "0", password),
        adminSession = await auth.findSession(adminToken);
      assert.equal(
        (
          await fetch(base + "/compras", {
            method: "POST",
            headers: {
              ...headers,
              Cookie: `del_sol_session=${adminToken}`,
              "X-CSRF-Token": "bad",
            },
            body: "{}",
          })
        ).status,
        403,
      );
      assert.ok(adminSession.csrfToken);
      const input = (quantity = 10) =>
        orderInput({
          number: randomInt(1, 2147483647),
          supplierId: suppliers[0],
          date: "2020-01-01",
          items: [{ productId: products[0], quantity }],
          requestId: randomUUID(),
        });
      await assert.rejects(() => repo.save(String(users[2]), input()));
      const original = input(),
        created = await repo.save(String(users[1]), original);
      orders.push(created.id);
      assert.equal(
        (await repo.save(String(users[1]), original)).id,
        created.id,
      );
      await assert.rejects(() =>
        repo.save(String(users[1]), {
          ...original,
          number: original.number + 1,
        }),
      );
      let order = await repo.get(created.id);
      assert.equal(order.state, "pending");
      assert.equal(order.items[0].pending, 10);
      const edit = orderInput(
        { ...original, version: 0, requestId: randomUUID() },
        true,
      );
      await repo.save(String(users[0]), edit, created.id);
      await assert.rejects(() =>
        repo.save(
          String(users[0]),
          { ...edit, requestId: randomUUID() },
          created.id,
        ),
      );
      order = await repo.get(created.id);
      const receive = (
        quantity,
        reference = prefix + randomBytes(2).toString("hex"),
      ) =>
        receiptInput({
          local: 1,
          date: "2020-01-02",
          reference,
          note: "Test",
          items: [{ detailId: order.items[0].id, quantity }],
          requestId: randomUUID(),
        });
      const first = receive(4),
        r = await repo.receive(String(users[0]), created.id, first);
      assert.equal(
        (await repo.receive(String(users[0]), created.id, first)).id,
        r.id,
      );
      assert.equal((await repo.get(created.id)).state, "partial");
      await assert.rejects(() =>
        repo.receive(String(users[0]), created.id, {
          ...first,
          items: [{ detailId: order.items[0].id, quantity: 5 }],
        }),
      );
      await assert.rejects(() =>
        repo.save(
          String(users[0]),
          { ...edit, version: 2, requestId: randomUUID() },
          created.id,
        ),
      );
      await assert.rejects(() =>
        repo.cancel(
          String(users[0]),
          created.id,
          cancelInput({ version: 2, reason: "Test", requestId: randomUUID() }),
        ),
      );
      await assert.rejects(() =>
        repo.receive(String(users[0]), created.id, receive(7)),
      );
      const race = await Promise.allSettled([
        repo.receive(String(users[0]), created.id, receive(6)),
        repo.receive(String(users[1]), created.id, receive(6)),
      ]);
      assert.equal(race.filter((v) => v.status === "fulfilled").length, 1);
      assert.equal((await repo.get(created.id)).state, "received");
      const [policy] = await db.query(
        "SELECT activo FROM configuracion_stock WHERE id=1",
      );
      const [stock] = await db.execute(
        "SELECT Stock FROM Stock_Producto WHERE Id_Producto=? AND Local=1",
        [products[0]],
      );
      assert.equal(Number(stock[0]?.Stock ?? 0), policy[0].activo ? 10 : 0);
      for (const s of suppliers) {
        const [i] = await db.execute(
          "INSERT INTO Factura(Numero,Monto,Id_Proveedor,`Fecha_emisión`,Fecha_Vencimiento) VALUES (?,100,?,?,?)",
          [prefix.slice(0, 13), s, "2020-01-01", "2020-02-01"],
        );
        invoices.push(i.insertId);
      }
      await assert.rejects(() =>
        repo.link(
          String(users[0]),
          r.id,
          invoiceInput({ invoiceId: invoices[1], requestId: randomUUID() }),
        ),
      );
      const link = invoiceInput({
        invoiceId: invoices[0],
        requestId: randomUUID(),
      });
      await repo.link(String(users[0]), r.id, link);
      await repo.link(String(users[0]), r.id, link);
      assert.equal((await repo.receipt(r.id)).invoiceId, invoices[0]);
      const [balance] = await db.execute(
        "SELECT Monto_total FROM Cuenta_Con_Proveedor WHERE Id_Proveedor=?",
        [suppliers[0]],
      );
      assert.equal(balance[0].Monto_total, "0.00");
      const blank = await repo.save(String(users[0]), input());
      orders.push(blank.id);
      await repo.cancel(
        String(users[0]),
        blank.id,
        cancelInput({ version: 0, reason: "Prueba", requestId: randomUUID() }),
      );
      assert.equal((await repo.get(blank.id)).state, "cancelled");
      await assert.rejects(() =>
        repo.receive(String(users[0]), blank.id, first),
      );
      // Fallo antes de confirmar auditoría: recepción y stock deben revertirse juntos.
      const rollback = await repo.save(String(users[0]), input());
      orders.push(rollback.id);
      const fresh = await repo.get(rollback.id);
      const failed = receiptInput({
        local: 1,
        date: "2020-01-02",
        reference: prefix + "FAIL",
        items: [{ detailId: fresh.items[0].id, quantity: 1 }],
        requestId: randomUUID(),
      });
      const getConnection = db.getConnection.bind(db);
      db.getConnection = async () => {
        const c = await getConnection(),
          execute = c.execute.bind(c);
        c.execute = async (sql, ...args) => {
          if (
            typeof sql === "string" &&
            sql.includes("INSERT INTO auditoria_eventos") &&
            args[0]?.includes("compras")
          )
            throw Error("Fallo de auditoría simulado");
          return execute(sql, ...args);
        };
        const release = c.release.bind(c);
        c.release = () => {
          c.execute = execute;
          c.release = release;
          release();
        };
        return c;
      };
      try {
        await assert.rejects(() =>
          repo.receive(String(users[0]), rollback.id, failed),
        );
      } finally {
        db.getConnection = getConnection;
      }
      assert.equal((await repo.get(rollback.id)).receipts.length, 0);
      assert.equal((await repo.get(rollback.id)).state, "pending");
      const status = await fetch(base + "/compras?state=received", {
        headers: { ...headers, Cookie: `del_sol_session=${adminToken}` },
      });
      assert.equal(status.status, 200);
    } finally {
      for (const id of orders) {
        await db.execute(
          "DELETE FROM Recepcion_Compra_Detalle WHERE Id_Orden_Compra=?",
          [id],
        );
        await db.execute(
          "DELETE FROM Recepcion_Compra WHERE Id_Orden_Compra=?",
          [id],
        );
        await db.execute(
          "DELETE FROM Orden_Compra_Detalle WHERE Id_Orden_Compra=?",
          [id],
        );
        await db.execute("DELETE FROM orden_compra_estado WHERE orden_id=?", [
          id,
        ]);
        await db.execute("DELETE FROM Orden_Compra WHERE Id=?", [id]);
      }
      for (const id of invoices)
        await db.execute("DELETE FROM Factura WHERE Id=?", [id]);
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
      for (const id of suppliers) {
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
      await app.close();
    }
  },
);
