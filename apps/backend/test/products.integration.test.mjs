import { mysqlSecurity } from "../scripts/mysql-security.mjs";
// #==========# API Y MYSQL REALES, SOLO REGISTROS TEMPORALES #==========#
import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import mysql from "mysql2/promise";
import * as argon2 from "argon2";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "../dist/app.module.js";
import { AuthService } from "../dist/auth/auth.service.js";
import { DatabaseService } from "../dist/database/database.service.js";
import { setupSwagger } from "../dist/config/swagger.config.js";

import "./test-env.mjs";
test(
  "productos y stock: modelo, roles, decimales, concurrencia, reintentos y rollback",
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
    const prefix = "p_" + randomBytes(5).toString("hex"),
      password = randomBytes(20).toString("hex");
    const users = [],
      employees = [],
      brands = [];
    let app;
    try {
      const [roles] = await db.query(
        "SELECT Id,`Descripción` AS name FROM Rol",
      );
      const hash = await argon2.hash(password, { type: argon2.argon2id });
      for (const name of [
        "Administrador del sistema",
        "Administrativo general",
        "Administrativo de ventas",
        null,
      ]) {
        const [employee] = await db.execute(
          "INSERT INTO Empleado(Nombre,Apellido) VALUES (?,?)",
          [prefix, "Prueba"],
        );
        employees.push(employee.insertId);
        const [user] = await db.execute(
          "INSERT INTO Usuario(Nombre,`Contraseña`,Id_empleado,Id_Rol) VALUES (?,?,?,?)",
          [
            prefix + "_" + users.length,
            hash,
            employee.insertId,
            name ? roles.find((role) => role.name === name).Id : null,
          ],
        );
        users.push(user.insertId);
        await db.execute(
          "INSERT INTO usuario_seguridad(usuario_id) VALUES (?)",
          [user.insertId],
        );
      }
      app = await NestFactory.create(AppModule, { logger: false });
      app.setGlobalPrefix("api");
      setupSwagger(app);
      await app.listen(0, "127.0.0.1");
      const base = (await app.getUrl()) + "/api",
        auth = app.get(AuthService);
      const headers = [];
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
      assert.equal(
        (await call("/productos", "GET", undefined, {})).status,
        401,
      );
      for (const path of [
        "/productos",
        "/marcas",
        "/stock",
        "/stock/movimientos",
      ])
        assert.equal(
          (await call(path, "GET", undefined, headers[3])).status,
          403,
        );
      for (const h of headers.slice(0, 3))
        assert.equal(
          (await call("/productos", "GET", undefined, h)).status,
          200,
        );
      assert.equal(
        (
          await call(
            "/marcas",
            "POST",
            { description: prefix },
            { ...headers[0], "X-CSRF-Token": "incorrecto" },
          )
        ).status,
        403,
      );
      const brandResponse = await call(
        "/marcas",
        "POST",
        { description: prefix + " Marca" },
        headers[1],
      );
      assert.equal(brandResponse.status, 201);
      const brand = await brandResponse.json();
      brands.push(brand.id);
      const payload = {
        code: prefix + "_1",
        name: prefix + " Producto",
        brandId: brand.id,
        retailPrice: "99999999999999999999.99",
        wholesalePrice: "12345.67",
        purchasePrice: null,
      };
      const createdResponse = await call(
        "/productos",
        "POST",
        payload,
        headers[2],
      );
      assert.equal(
        createdResponse.status,
        201,
        await createdResponse.clone().text(),
      );
      const product = await createdResponse.json();
      assert.equal(product.retailPrice, payload.retailPrice);
      assert.equal(product.wholesalePrice, "12345.67");
      assert.equal(product.purchasePrice, null);
      const [priceColumns] = await db.query(
        "SELECT NUMERIC_PRECISION AS precisionValue,NUMERIC_SCALE AS scaleValue,DATA_TYPE AS type FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='Produto' AND column_name LIKE 'Precio_%'",
      );
      assert.equal(priceColumns.length, 3);
      for (const c of priceColumns) {
        assert.equal(c.type, "decimal");
        assert.equal(c.precisionValue, 22);
        assert.equal(c.scaleValue, 2);
      }
      const [productColumns] = await db.query(
        "SELECT column_name AS name FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='Produto' ORDER BY ordinal_position",
      );
      assert.deepEqual(
        productColumns.map((row) => row.name),
        [
          "Id",
          "Código",
          "Nombre",
          "Id_Marca",
          "Precio_Minorista",
          "Precio_Mayorista",
          "Precio_Compra",
        ],
      );
      assert.equal(
        (
          await call("/productos", "POST", {
            ...payload,
            code: payload.code.toUpperCase(),
          })
        ).status,
        409,
      );
      assert.equal(
        (
          await call("/productos", "POST", {
            ...payload,
            code: prefix + "_bad",
            retailPrice: 1.23,
          })
        ).status,
        400,
      );
      assert.equal(
        (
          await call("/productos", "POST", {
            ...payload,
            code: prefix + "_bad",
            brandId: 2147483647,
          })
        ).status,
        404,
      );
      const stockResponse = await call(`/stock?search=${prefix}`);
      assert.equal(stockResponse.headers.get("cache-control"), "no-store");
      const stock = await stockResponse.json();
      assert.equal(stock.total, 3);
      assert.ok(
        stock.items.every((row) => row.stock === 0 && row.minimum === 0),
      );
      const first = stock.items.find((row) => row.local === 1);
      assert.equal(
        (
          await call(
            `/stock/${first.id}/minimo`,
            "PATCH",
            { minimum: 5 },
            headers[2],
          )
        ).status,
        200,
      );
      const low = await (
        await call(`/stock?search=${prefix}&level=low&local=1`)
      ).json();
      assert.equal(low.total, 1);
      const move = {
        productId: product.id,
        local: 1,
        type: "ingreso",
        quantity: 10,
        reason: prefix + " Inicial",
        requestId: randomUUID(),
      };
      const incoming = await call(
        "/stock/movimientos",
        "POST",
        move,
        headers[2],
      );
      assert.equal(incoming.status, 201, await incoming.clone().text());
      assert.equal((await incoming.json()).stock, 10);
      const replay = await (
        await call("/stock/movimientos", "POST", move, headers[2])
      ).json();
      assert.equal(replay.replayed, true);
      assert.equal(replay.stock, 10);
      assert.equal(
        (
          await call(
            "/stock/movimientos",
            "POST",
            { ...move, quantity: 9 },
            headers[2],
          )
        ).status,
        409,
      );
      const concurrent = await Promise.all(
        [1, 2].map((index) =>
          call(
            "/stock/movimientos",
            "POST",
            { ...move, type: "egreso", quantity: 7, requestId: randomUUID() },
            headers[index],
          ),
        ),
      );
      assert.deepEqual(
        concurrent.map((response) => response.status).sort(),
        [201, 409],
      );
      let current = await (
        await call(`/stock?search=${prefix}&local=1`)
      ).json();
      assert.equal(current.items[0].stock, 3);
      assert.equal(
        (
          await call(`/productos/${product.id}/status`, "PATCH", {
            active: false,
          })
        ).status,
        409,
      );
      assert.equal(
        (
          await call("/stock/movimientos", "POST", {
            ...move,
            quantity: 2147483647,
            requestId: randomUUID(),
          })
        ).status,
        400,
      );
      assert.equal(
        (
          await call("/stock/movimientos", "POST", {
            ...move,
            local: 999,
            requestId: randomUUID(),
          })
        ).status,
        400,
      );
      assert.equal(
        (
          await call("/stock/movimientos", "POST", {
            ...move,
            quantity: 1.5,
            requestId: randomUUID(),
          })
        ).status,
        400,
      );
      const edited = await call(`/productos/${product.id}`, "PATCH", {
        ...payload,
        name: prefix + " Editado",
        retailPrice: "12.30",
      });
      assert.equal(edited.status, 200);
      current = await (await call(`/stock?search=${prefix}&local=1`)).json();
      assert.equal(
        current.items[0].stock,
        3,
        "Editar el catálogo no altera stock",
      );
      assert.equal(
        (
          await call(
            `/marcas/${brand.id}`,
            "PATCH",
            { description: prefix + " Marca editada" },
            headers[2],
          )
        ).status,
        200,
      );
      assert.equal(
        (await (await call(`/productos?search=${prefix}&brand=editada`)).json())
          .total,
        1,
      );
      const movements = await (
        await call(
          `/stock/movimientos?search=${prefix}&local=1&action=ingreso`,
          "GET",
          undefined,
          headers[2],
        )
      ).json();
      assert.equal(
        movements.total,
        1,
        "El reintento no agrega un segundo ingreso",
      );
      assert.equal(movements.items[0].detail.after.stock, 10);
      assert.equal(
        (
          await call(
            "/stock/movimientos?module=usuarios",
            "GET",
            undefined,
            headers[2],
          )
        ).status,
        400,
      );
      assert.equal(
        (await call("/auditoria", "GET", undefined, headers[2])).status,
        403,
      );

      // Un evento que no puede persistirse debe revertir catálogo y existencias.
      const pool = app.get(DatabaseService).pool,
        original = pool.getConnection.bind(pool);
      pool.getConnection = async () => {
        const connection = await original(),
          execute = connection.execute.bind(connection),
          release = connection.release.bind(connection);
        connection.execute = (sql, params) => {
          if (sql.includes("INSERT INTO auditoria_eventos"))
            throw Error("Fallo simulado");
          return execute(sql, params);
        };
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
            await call("/productos", "POST", {
              ...payload,
              code: prefix + "_fail",
            })
          ).status,
          500,
        );
        assert.equal(
          (
            await call("/stock/movimientos", "POST", {
              ...move,
              quantity: 2,
              requestId: randomUUID(),
            })
          ).status,
          500,
        );
      } finally {
        pool.getConnection = original;
      }
      const [failed] = await db.execute(
        "SELECT Id FROM Produto WHERE `Código`=?",
        [prefix + "_fail"],
      );
      assert.equal(failed.length, 0);
      current = await (await call(`/stock?search=${prefix}&local=1`)).json();
      assert.equal(current.items[0].stock, 3);
      await call("/stock/movimientos", "POST", {
        ...move,
        type: "egreso",
        quantity: 3,
        requestId: randomUUID(),
      });
      const deactivated = await call(
        `/productos/${product.id}/status`,
        "PATCH",
        { active: false },
      );
      assert.equal(deactivated.status, 200);
      assert.equal((await deactivated.json()).active, false);
      assert.equal(
        (
          await call("/stock/movimientos", "POST", {
            ...move,
            requestId: randomUUID(),
          })
        ).status,
        409,
      );
      assert.equal(
        (await (await call(`/productos?search=${prefix}`)).json()).total,
        0,
      );
      assert.equal(
        (await (await call(`/productos?search=${prefix}&active=false`)).json())
          .total,
        1,
      );
      assert.equal(
        (
          await call(`/productos/${product.id}/status`, "PATCH", {
            active: true,
          })
        ).status,
        200,
      );
      const raceProduct = await (
        await call("/productos", "POST", { ...payload, code: prefix + "_race" })
      ).json();
      const race = await Promise.all([
        call(
          `/productos/${raceProduct.id}/status`,
          "PATCH",
          { active: false },
          headers[1],
        ),
        call(
          "/stock/movimientos",
          "POST",
          {
            ...move,
            productId: raceProduct.id,
            quantity: 1,
            requestId: randomUUID(),
          },
          headers[2],
        ),
      ]);
      assert.equal(
        race.filter((response) => response.ok).length,
        1,
        "Baja e ingreso concurrentes: solo uno puede confirmarse",
      );
      assert.ok(race.some((response) => response.status === 409));
      const raceState = await (
        await call(`/productos/${raceProduct.id}`)
      ).json();
      const raceStocks = await (
        await call(`/stock?search=${prefix}_race&active=all`)
      ).json();
      assert.ok(
        raceState.active || raceStocks.items.every((row) => row.stock === 0),
        "Un producto dado de baja nunca queda con existencias por una lectura anterior al bloqueo",
      );
      for (let i = 0; i < 11; i++)
        assert.equal(
          (
            await call("/productos", "POST", {
              ...payload,
              code: prefix + "_x" + i,
            })
          ).status,
          201,
        );
      const listing = await (
        await call(`/productos?search=${prefix}&pageSize=5&active=all`)
      ).json();
      assert.equal(listing.total, 13);
      assert.equal(listing.items.length, 5);
      const second = await (
        await call(`/productos?search=${prefix}&pageSize=5&page=2&active=all`)
      ).json();
      assert.ok(
        !listing.items.some((a) => second.items.some((b) => a.id === b.id)),
      );
      assert.equal(
        (await call(`/productos/${product.id}`, "DELETE")).status,
        404,
      );
      const specification = await (await fetch(base + "/docs-json")).json();
      for (const route of [
        "/api/productos",
        "/api/marcas",
        "/api/stock",
        "/api/stock/movimientos",
      ])
        assert.ok(specification.paths[route]);
    } finally {
      await app?.close();
      for (const id of users)
        await db.execute("DELETE FROM auditoria_eventos WHERE actor_id=?", [
          id,
        ]);
      const [products] = await db.execute(
        "SELECT Id FROM Produto WHERE LEFT(`Código`,?)=?",
        [prefix.length, prefix],
      );
      for (const row of products) {
        await db.execute("DELETE FROM Stock_Producto WHERE Id_Producto=?", [
          row.Id,
        ]);
        await db.execute("DELETE FROM producto_estado WHERE producto_id=?", [
          row.Id,
        ]);
        await db.execute("DELETE FROM Produto WHERE Id=?", [row.Id]);
      }
      const [extraBrands] = await db.execute(
        "SELECT Id FROM Marca WHERE LEFT(`Descripción`,?)=?",
        [prefix.length, prefix],
      );
      for (const id of new Set([
        ...brands,
        ...extraBrands.map((row) => row.Id),
      ]))
        await db.execute("DELETE FROM Marca WHERE Id=?", [id]);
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
