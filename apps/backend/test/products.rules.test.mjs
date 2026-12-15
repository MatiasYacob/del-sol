// #==========# PRECISIÓN, MODELO ORIGINAL Y VALIDACIONES #==========#
import test from "node:test";
import assert from "node:assert/strict";
import {
  money,
  productInput,
  movementInput,
  catalogQuery,
  integer,
} from "../dist/products/products.validation.js";
import { ProductsConfig } from "../dist/products/products.config.js";
import { ProductsRepository } from "../dist/products/products.repository.js";
import { auditSnapshot } from "../dist/audit/audit.writer.js";
import { randomUUID } from "node:crypto";

test("productos: DECIMAL(22,2) conserva precisión completa sin Number", () => {
  assert.equal(money("99999999999999999999.99"), "99999999999999999999.99");
  assert.equal(money("00001.5"), "1.50");
  assert.equal(money("0"), "0.00");
  assert.equal(money(null), null);
  for (const value of [
    1.25,
    -1,
    "-1",
    "1e4",
    "0.001",
    "1,20",
    "1.000,20",
    "100000000000000000000.00",
    "NaN",
    {},
    " 1.00",
  ])
    assert.throws(() => money(value));
});

test("productos: campos originales, unidades enteras y movimiento identificable", () => {
  const product = {
    code: "A001",
    name: "Producto",
    brandId: 1,
    retailPrice: "10.10",
  };
  assert.equal(productInput(product).purchasePrice, null);
  assert.throws(() => productInput({ ...product, code: "A".repeat(21) }));
  assert.throws(() => productInput({ ...product, name: "A".repeat(101) }));
  assert.throws(() => productInput({ ...product, category: "Inventada" }));
  const movement = {
    productId: 1,
    local: 1,
    type: "ingreso",
    quantity: 2,
    reason: "Inicial",
    requestId: randomUUID(),
  };
  assert.equal(movementInput(movement).quantity, 2);
  for (const quantity of [0, -1, 1.5, 2147483648, "1 OR 1=1"])
    assert.throws(() => movementInput({ ...movement, quantity }));
  assert.throws(() => movementInput({ ...movement, reason: "" }));
  assert.throws(() => movementInput({ ...movement, requestId: "repetido" }));
  assert.equal(integer("0", "Mínimo", true), 0);
  assert.throws(() => catalogQuery({ pageSize: "51" }));
  assert.throws(() => catalogQuery({ search: ["dato"] }));
  assert.throws(() => catalogQuery({ level: "negativo" }, true));
});

test("productos: locales configurables sin tablas ni asignaciones inventadas", () => {
  const config = (value) => ({ get: () => value });
  assert.deepEqual(new ProductsConfig(config("3,1,2")).locals, [1, 2, 3]);
  for (const value of ["", "1,1", "0", "1,abc", "1,2147483648"])
    assert.throws(() => new ProductsConfig(config(value)));
});

test("productos: actor inactivo o sin rol no escribe aunque el guard se haya ejecutado antes", async () => {
  for (const active of [false, true]) {
    const calls = [];
    const connection = {
      async query(sql) {
        assert.match(sql, /READ COMMITTED/);
      },
      async beginTransaction() {
        calls.push("begin");
      },
      async execute(sql) {
        if (sql.includes("FROM Usuario"))
          return [[{ Id: 1, Id_Rol: null, activo: active }]];
        return [[]];
      },
      async rollback() {
        calls.push("rollback");
      },
      release() {
        calls.push("release");
      },
    };
    const repository = new ProductsRepository({
      pool: {
        async getConnection() {
          return connection;
        },
      },
    });
    await assert.rejects(
      repository.transaction("1", async () => {
        calls.push("write");
      }),
      (error) => error.getStatus() === 403,
    );
    assert.deepEqual(calls, ["begin", "rollback", "release"]);
  }
  const snapshot = auditSnapshot("stock", {
    productId: 1,
    stock: 5,
    reason: "Inicial",
    password: "secreto",
    token: "token",
  });
  assert.equal(snapshot.stock, 5);
  assert.ok(!JSON.stringify(snapshot).includes("secreto"));
});
