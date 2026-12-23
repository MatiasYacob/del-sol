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
import { saleInput } from "../dist/sales/sales.validation.js";

import "./test-env.mjs";
test("ventas: rechaza precios enviados, productos repetidos y cantidades inválidas", () => {
  const input = {
    clientId: 1,
    local: 1,
    items: [{ productId: 1, quantity: 1 }],
    requestId: randomUUID(),
  };
  assert.throws(() => saleInput({ ...input, amount: "0.01" }));
  assert.throws(() =>
    saleInput({
      ...input,
      items: [{ productId: 1, quantity: 1, unitPrice: "0.01" }],
    }),
  );
  assert.throws(() =>
    saleInput({
      ...input,
      items: [
        { productId: 1, quantity: 1 },
        { productId: 1, quantity: 2 },
      ],
    }),
  );
  assert.throws(() =>
    saleInput({ ...input, items: [{ productId: 1, quantity: 1.5 }] }),
  );
  assert.throws(() => saleInput({ ...input, items: [] }));
});

test(
  "ventas mayoristas: permisos, stock, deuda FIFO, reintentos, concurrencia y rollback",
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
    const prefix = "sale_" + randomBytes(5).toString("hex"),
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
      const payload = {
        clientId: client,
        local: 1,
        items: [{ productId: product, quantity: 2 }],
        note: prefix,
        requestId: randomUUID(),
      };
      assert.equal((await call("/ventas", "POST", payload, {})).status, 401);
      assert.equal(
        (await call("/ventas", "POST", payload, headers[3])).status,
        403,
      );
      assert.equal(
        (
          await call("/ventas", "POST", payload, {
            ...headers[0],
            "X-CSRF-Token": "",
          })
        ).status,
        403,
      );
      assert.equal(
        (await call("/ventas", "POST", { ...payload, local: 99 })).status,
        400,
      );
      assert.equal(
        (await call("/ventas", "POST", { ...payload, amount: "1.00" })).status,
        400,
      );
      const first = await call("/ventas", "POST", payload, headers[2]);
      assert.equal(first.status, 201);
      const sale = await first.json();
      assert.equal(sale.amount, "200.50");
      assert.equal(sale.balance, "1200.50");
      const replay = await (
        await call("/ventas", "POST", payload, headers[2])
      ).json();
      assert.equal(replay.replayed, true);
      assert.equal(replay.id, sale.id);
      assert.equal(
        (
          await call(
            "/ventas",
            "POST",
            { ...payload, note: "Cambio" },
            headers[2],
          )
        ).status,
        409,
      );
      let detail = await (await call(`/clientes/${client}`)).json();
      assert.equal(detail.overdueBalance, "1000.00");
      assert.equal(detail.daysUntilNextDue, 30);
      const pay = (amount) =>
        call(
          `/clientes/${client}/pagos`,
          "POST",
          { amount, method: "efectivo", requestId: randomUUID() },
          headers[2],
        );
      assert.equal((await pay("400.00")).status, 201);
      detail = await (await call(`/clientes/${client}`)).json();
      assert.equal(detail.overdueBalance, "600.00");
      assert.equal(detail.balance, "800.50");
      assert.equal(detail.daysUntilNextDue, 30);
      const filtered = await (
        await call(`/clientes?debt=overdue&search=${prefix}`)
      ).json();
      assert.equal(filtered.total, 1);
      assert.equal((await pay("650.00")).status, 201);
      detail = await (await call(`/clientes/${client}`)).json();
      assert.equal(detail.overdueBalance, "0.00");
      assert.equal(detail.balance, "150.50");
      assert.equal(detail.daysUntilNextDue, 30);
      assert.equal(
        (await (await call(`/clientes?debt=overdue&search=${prefix}`)).json())
          .total,
        0,
      );
      const history = await (
        await call(`/clientes/${client}/movimientos?action=crear`)
      ).json();
      assert.equal(history.total, 1);
      assert.equal(
        history.items[0].detail.after.reference,
        `Remito ${sale.number}`,
      );
      const stock = async () =>
        Number(
          (
            await db.execute(
              "SELECT Stock FROM Stock_Producto WHERE Id_Producto=? AND Local=1",
              [product],
            )
          )[0][0].Stock,
        );
      assert.equal(await stock(), 18);
      const [before] = await db.execute(
        "SELECT COUNT(*) AS count FROM Remito WHERE Id_Cliente=?",
        [client],
      );
      assert.equal(
        (
          await call("/ventas", "POST", {
            ...payload,
            items: [{ productId: product, quantity: 19 }],
            requestId: randomUUID(),
          })
        ).status,
        409,
      );
      const [after] = await db.execute(
        "SELECT COUNT(*) AS count FROM Remito WHERE Id_Cliente=?",
        [client],
      );
      assert.equal(after[0].count, before[0].count);
      assert.equal(await stock(), 18);
      const pool = app.get(DatabaseService).pool,
        original = pool.getConnection.bind(pool);
      pool.getConnection = async () => {
        const connection = await original(),
          execute = connection.execute.bind(connection),
          release = connection.release.bind(connection);
        connection.execute = (sql, params) =>
          sql.includes("INSERT INTO auditoria_eventos")
            ? Promise.reject(new Error("Prueba rollback"))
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
            await call("/ventas", "POST", {
              ...payload,
              requestId: randomUUID(),
            })
          ).status,
          500,
        );
      } finally {
        pool.getConnection = original;
      }
      assert.equal(await stock(), 18);
      assert.equal(
        (await (await call(`/clientes/${client}`)).json()).balance,
        "150.50",
      );
      // Dos vendedores compiten por el mismo stock: solo una venta puede consumirlo.
      const race = await Promise.all(
        [0, 1].map((index) =>
          call(
            "/ventas",
            "POST",
            {
              ...payload,
              items: [{ productId: product, quantity: 18 }],
              requestId: randomUUID(),
            },
            headers[index],
          ),
        ),
      );
      assert.equal(
        race.filter((response) => response.status === 201).length,
        1,
      );
      assert.equal(
        race.filter((response) => response.status === 409).length,
        1,
      );
      assert.equal(await stock(), 0);
      assert.equal(
        (
          await call(
            "/ventas",
            "POST",
            { ...payload, requestId: randomUUID() },
            headers[2],
          )
        ).status,
        409,
      );
      const listing = await (
        await call(`/ventas?search=${prefix}&pageSize=1`)
      ).json();
      assert.equal(listing.total, 2);
      assert.equal(listing.items.length, 1);
      const [columns] = await db.query(
        "SELECT COLUMN_NAME AS name,DATA_TYPE AS type FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='Remito'",
      );
      assert.equal(
        columns.find((c) => c.name === "Monto_Total").type,
        "decimal",
      );
      assert.ok(columns.some((c) => c.name === "Observación"));
    } finally {
      await app?.close();
      for (const id of users) {
        await db.execute("DELETE FROM Movimiento_Caja WHERE Id_Usuario=?", [
          id,
        ]);
        await db.execute("DELETE FROM Caja_Turno WHERE Id_Usuario=?", [id]);
      }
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
