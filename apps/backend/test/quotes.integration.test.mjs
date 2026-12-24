// #==========# COTIZAR NO ES VENDER: INTEGRACIÓN Y AUSENCIA DE EFECTOS #==========#
import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import * as argon2 from "argon2";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "../dist/app.module.js";
import { DatabaseService } from "../dist/database/database.service.js";
import { AuthService } from "../dist/auth/auth.service.js";
import { QuotesRepository } from "../dist/quotes/quotes.repository.js";
import {
  quoteInput,
  quoteCancel,
  quoteQuery,
} from "../dist/quotes/quotes.validation.js";
import "./test-env.mjs";
test(
  "presupuestos: precios y destinatario conservados, roles, concurrencia, reintentos y cero efectos",
  { timeout: 90000 },
  async () => {
    const app = await NestFactory.create(AppModule, { logger: false });
    app.setGlobalPrefix("api");
    await app.listen(0, "127.0.0.1");
    const db = app.get(DatabaseService).pool,
      repo = app.get(QuotesRepository),
      prefix = "quote_" + randomBytes(4).toString("hex"),
      users = [];
    let product, brand, zone, client;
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
      const [p] = await db.execute(
        "INSERT INTO Produto(`Código`,Nombre,Id_Marca,Precio_Minorista,Precio_Mayorista) VALUES (?,?,?,?,?)",
        [prefix, prefix, brand, "100.25", "80.00"],
      );
      product = p.insertId;
      await db.execute("INSERT INTO producto_estado(producto_id) VALUES (?)", [
        product,
      ]);
      await db.execute(
        "INSERT INTO Stock_Producto(Id_Producto,Stock,Stock_Minimo,Local) VALUES (?,0,7,1)",
        [product],
      );
      const [z] = await db.execute(
        "INSERT INTO Zona(`Descripción`) VALUES (?)",
        [prefix],
      );
      zone = z.insertId;
      const [c] = await db.execute(
        "INSERT INTO Cliente(Nombre,`Dirección`,`Teléfono`,Mail,Id_Zona) VALUES (?,?,?,?,?)",
        [prefix, "Dirección original", "Test", "test@demo.invalid", zone],
      );
      client = c.insertId;
      await db.execute(
        "INSERT INTO Cuenta_Cte(ID_Cliente,Saldo) VALUES (?,123.45)",
        [client],
      );
      const input = (patch = {}) =>
        quoteInput({
          kind: "retail",
          clientId: client,
          local: 1,
          date: "2020-01-01",
          validUntil: null,
          items: [{ productId: product, quantity: 2, discount: "10.00" }],
          requestId: randomUUID(),
          ...patch,
        });
      const tokens = [];
      for (let i = 0; i < 3; i++) {
        const token = await app.get(AuthService).login(prefix + i, password),
          session = await app.get(AuthService).findSession(token);
        tokens.push({
          Cookie: `del_sol_session=${token}`,
          Origin: process.env.FRONTEND_ORIGIN,
          "X-CSRF-Token": session.csrfToken,
          "Content-Type": "application/json",
        });
      }
      const base = (await app.getUrl()) + "/api";
      assert.equal((await fetch(base + "/presupuestos")).status, 401);
      assert.equal(
        (
          await fetch(base + "/presupuestos", {
            method: "POST",
            headers: { ...tokens[2], "X-CSRF-Token": "bad" },
            body: JSON.stringify(input()),
          })
        ).status,
        403,
      );
      for (const h of tokens)
        assert.equal(
          (await fetch(base + "/presupuestos", { headers: h })).status,
          200,
        );
      const original = input(),
        first = await repo.save(String(users[2]), original),
        saved = await repo.get(first.id);
      assert.equal(saved.total, "180.45");
      assert.equal(saved.totalDiscount, "20.05");
      assert.equal(saved.items[0].unitPrice, "100.25");
      assert.equal(saved.recipientName, prefix);
      assert.equal((await repo.save(String(users[2]), original)).id, first.id);
      await assert.rejects(() =>
        repo.save(String(users[2]), { ...original, note: "Cambió" }),
      );
      await db.execute(
        "UPDATE Produto SET Precio_Minorista=999,Nombre=? WHERE Id=?",
        [prefix + " cambiado", product],
      );
      await db.execute("UPDATE Cliente SET Nombre=?,`Dirección`=? WHERE id=?", [
        prefix + " cambiado",
        "Dirección nueva",
        client,
      ]);
      assert.equal((await repo.get(first.id)).recipientName, prefix);
      assert.equal((await repo.get(first.id)).items[0].name, prefix);
      const edit = quoteInput(
        {
          ...original,
          note: "Corrección explícita",
          version: 0,
          requestId: randomUUID(),
        },
        true,
      );
      await repo.save(String(users[0]), edit, first.id);
      let detail = await repo.get(first.id);
      assert.equal(detail.items[0].unitPrice, "100.25");
      assert.equal(detail.address, "Dirección original");
      assert.equal(detail.total, "180.45");
      assert.equal(detail.version, 1);
      await assert.rejects(() =>
        repo.save(
          String(users[1]),
          { ...edit, requestId: randomUUID() },
          first.id,
        ),
      );
      const concurrent = await Promise.allSettled([
        repo.save(
          String(users[0]),
          { ...edit, version: 1, note: "A", requestId: randomUUID() },
          first.id,
        ),
        repo.save(
          String(users[1]),
          { ...edit, version: 1, note: "B", requestId: randomUUID() },
          first.id,
        ),
      ]);
      assert.equal(
        concurrent.filter((r) => r.status === "fulfilled").length,
        1,
      );
      detail = await repo.get(first.id);
      const cancel = quoteCancel({
        reason: "Prueba",
        version: detail.version,
        requestId: randomUUID(),
      });
      await repo.cancel(String(users[1]), first.id, cancel);
      await repo.cancel(String(users[1]), first.id, cancel);
      assert.equal((await repo.get(first.id)).state, "cancelled");
      await assert.rejects(() =>
        repo.save(
          String(users[2]),
          { ...edit, version: detail.version + 1, requestId: randomUUID() },
          first.id,
        ),
      );
      const expired = await repo.save(
        String(users[0]),
        input({ kind: "wholesale", validUntil: "2020-01-02" }),
      );
      assert.equal((await repo.get(expired.id)).state, "expired");
      assert.equal((await repo.get(expired.id)).total, "144.00");
      const guest = await repo.save(
        String(users[1]),
        input({
          clientId: null,
          recipientName: "Destinatario libre",
          address: "Sin cuenta",
        }),
      );
      assert.equal((await repo.get(guest.id)).clientId, null);
      await assert.rejects(() =>
        repo.save(String(users[0]), input({ local: 2147483647 })),
      );
      await db.execute(
        "UPDATE producto_estado SET activo=0 WHERE producto_id=?",
        [product],
      );
      await assert.rejects(() => repo.save(String(users[0]), input()));
      assert.equal((await repo.get(first.id)).items[0].unitPrice, "100.25");
      await db.execute(
        "UPDATE producto_estado SET activo=1 WHERE producto_id=?",
        [product],
      );
      await db.execute(
        "UPDATE usuario_seguridad SET activo=0 WHERE usuario_id=?",
        [users[2]],
      );
      await assert.rejects(() => repo.save(String(users[2]), input()));
      await db.execute(
        "UPDATE usuario_seguridad SET activo=1 WHERE usuario_id=?",
        [users[2]],
      );
      const failed = input({ recipientName: "Rollback" }),
        getConnection = db.getConnection.bind(db);
      db.getConnection = async () => {
        const c = await getConnection(),
          execute = c.execute.bind(c);
        c.execute = async (sql, ...args) => {
          if (
            typeof sql === "string" &&
            sql.includes("INSERT INTO auditoria_eventos") &&
            args[0]?.includes("presupuestos")
          )
            throw Error("Auditoría no disponible");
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
      const [before] = await db.execute(
        "SELECT COUNT(*) AS total FROM Presupuesto WHERE Id_Usuario=?",
        [users[0]],
      );
      try {
        await assert.rejects(() => repo.save(String(users[0]), failed));
      } finally {
        db.getConnection = getConnection;
      }
      const [after] = await db.execute(
        "SELECT COUNT(*) AS total FROM Presupuesto WHERE Id_Usuario=?",
        [users[0]],
      );
      assert.equal(after[0].total, before[0].total);
      const [stock] = await db.execute(
        "SELECT Stock,Stock_Minimo FROM Stock_Producto WHERE Id_Producto=?",
        [product],
      );
      assert.equal(stock[0].Stock, 0);
      assert.equal(stock[0].Stock_Minimo, 7);
      const [balance] = await db.execute(
        "SELECT Saldo FROM Cuenta_Cte WHERE ID_Cliente=?",
        [client],
      );
      assert.equal(balance[0].Saldo, "123.45");
      for (const table of [
        "Venta_Minorista",
        "Caja_Turno",
        "Nota_Credito",
        "Pago_Cte",
        "Pago_a_Proveedor",
      ]) {
        const [count] = await db.query(
          `SELECT COUNT(*) AS total FROM ${table} WHERE Id_Usuario IN (${users.map(() => "?").join(",")})`,
          users,
        );
        assert.equal(count[0].total, 0);
      }
      const [sales] = await db.execute(
        "SELECT COUNT(*) AS total FROM Remito WHERE Id_Cliente=?",
        [client],
      );
      assert.equal(sales[0].total, 0);
      const [stockAudit] = await db.query(
        `SELECT COUNT(*) AS total FROM auditoria_eventos WHERE modulo='stock' AND actor_id IN (${users.map(() => "?").join(",")})`,
        users,
      );
      assert.equal(stockAudit[0].total, 0);
      const list = await repo.list(
        quoteQuery({ search: prefix, state: "cancelled" }),
      );
      assert.equal(list.total, 1);
    } finally {
      try {
        for (const id of users) {
          await db.execute(
            "DELETE d FROM Presupuesto_Detalle d JOIN Presupuesto p ON p.Id=d.Id_Presupuesto WHERE p.Id_Usuario=?",
            [id],
          );
          await db.execute(
            "DELETE e FROM presupuesto_estado e JOIN Presupuesto p ON p.Id=e.presupuesto_id WHERE p.Id_Usuario=?",
            [id],
          );
          await db.execute("DELETE FROM Presupuesto WHERE Id_Usuario=?", [id]);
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
      } finally {
        await app.close();
      }
    }
  },
);
