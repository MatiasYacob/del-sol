// #==========# PREPARADAS PARA GITHUB ACTIONS; SIN ESCRIBIR DATOS DE DESARROLLO #==========#
import "reflect-metadata";
import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { AssistantService } from "../dist/assistant/assistant.service.js";
import { AssistantRepository } from "../dist/assistant/assistant.repository.js";
import {
  assistantCommand,
  normalizeCuit,
  detailQuery,
} from "../dist/assistant/assistant.validation.js";
const session = (owner = "session-a") => ({
  tokenHash: owner,
  created: Date.now(),
  activity: Date.now(),
  user: { id: "1", roles: ["administrativo_ventas"] },
});
const clients = Array.from({ length: 7 }, (_, i) => ({
  id: i + 1,
  name: `Cliente ${i + 1}`,
  cuit: i ? null : "30123456789",
  zone: "Centro",
  active: i !== 2,
}));
function fixture(t) {
  const calls = [];
  const repository = {
    read: async (_s, work) => work({}),
    product: async (_c, code) =>
      code === "A1"
        ? {
            id: 1,
            code,
            name: "Producto",
            brand: "Marca",
            active: true,
            retailPrice: "99999999999999999999.99",
            wholesalePrice: "25.00",
          }
        : null,
    stocks: async () => [
      { local: 1, stock: 0, minimum: 5, level: "Agotado" },
      { local: 2, stock: 2, minimum: 5, level: "Bajo mínimo" },
      { local: 3, stock: 10, minimum: 5, level: "Disponible" },
    ],
    findClients: async (_c, value, by, page) => {
      calls.push({ value, by, page });
      const found =
        by === "cuit"
          ? clients.filter((c) => c.cuit === value)
          : clients.filter((c) => c.name.includes(value));
      return {
        items: found.slice((page - 1) * 5, page * 5),
        total: found.length,
        page,
        pageSize: 5,
      };
    },
    client: async (_c, id) => ({
      client: clients.find((c) => c.id === id),
      account: {
        balance: "500.00",
        overdueBalance: "300.00",
        nextDueAmount: "200.00",
        nextDueAt: "2030-01-01T00:00:00.000Z",
        daysUntilNextDue: 5,
      },
    }),
    movements: async () => ({ items: [], total: 0, page: 1, pageSize: 10 }),
    suggestions: async (_c, product, value, by) =>
      product
        ? [{ id: 1, name: "Producto", code: "A1", active: true }]
        : clients
            .filter((c) =>
              by === "cuit" ? c.cuit?.includes(value) : c.name.includes(value),
            )
            .slice(0, 8),
  };
  const service = new AssistantService(repository),
    s = session();
  t.after(() => service.onModuleDestroy());
  const step = (v, action, extra = {}) =>
    service.command(s, v.id, {
      action,
      version: v.version,
      requestId: randomUUID(),
      ...extra,
    });
  return { service, s, step, repository, calls };
}
test("CUIT mantiene precisión y las acciones rechazan campos ajenos", () => {
  assert.equal(normalizeCuit("30-12345678-9"), "30123456789");
  assert.equal(normalizeCuit("9123456789012345678"), "9123456789012345678");
  assert.throws(() => normalizeCuit("30 OR 1=1"));
  assert.throws(() => normalizeCuit(" "));
  assert.throws(() =>
    assistantCommand({
      action: "menu",
      version: 0,
      requestId: randomUUID(),
      id: 1,
    }),
  );
  assert.throws(() =>
    assistantCommand({ action: "sql", version: 0, requestId: randomUUID() }),
  );
  assert.throws(() => detailQuery({ version: "NaN" }));
});
test("el desplegable no avanza la conversación y valida la coincidencia seleccionada", async (t) => {
  const { service, s, step } = fixture(t);
  let v = await service.create(s, { requestId: randomUUID() });
  v = await step(v, "clients");
  v = await step(v, "information");
  const q = {
    version: String(v.version),
    value: "Cliente 7",
    searchBy: "name",
  };
  const options = await service.suggestions(s, v.id, q);
  assert.deepEqual(
    options.items.map((c) => c.id),
    [7],
  );
  await assert.rejects(
    service.suggestions(session("other"), v.id, q),
    /terminó/,
  );
  await assert.rejects(
    step(v, "select", { id: 1, value: "Cliente 7", searchBy: "name" }),
    /coincidencias/,
  );
  v = await step(v, "select", { id: 7, value: "Cliente 7", searchBy: "name" });
  assert.equal(v.result.client.id, 7);
  await assert.rejects(service.suggestions(s, v.id, q), /cambió/);
  v = await step(v, "back");
  v = await step(v, "select", { id: 1, value: "", searchBy: "name" });
  assert.equal(v.result.client.id, 1);
});
test("precios exactos, código inexistente, reintentos y aislamiento de sesiones", async (t) => {
  const { service, s, step } = fixture(t),
    requestId = randomUUID();
  let v = await service.create(s, { requestId });
  assert.equal((await service.create(s, { requestId })).id, v.id);
  await assert.rejects(
    service.command(session("other"), v.id, {
      action: "products",
      version: 0,
      requestId: randomUUID(),
    }),
    /terminó/,
  );
  v = await step(v, "products");
  v = await step(v, "price");
  v = await step(v, "search", { value: "desconocido" });
  assert.equal(v.step, "await-product");
  const input = {
    action: "search",
    value: "A1",
    version: v.version,
    requestId: randomUUID(),
  };
  v = await service.command(s, v.id, input);
  assert.equal(v.result.product.retailPrice, "99999999999999999999.99");
  assert.equal(v.result.product.purchasePrice, undefined);
  assert.equal((await service.command(s, v.id, input)).version, v.version);
  await assert.rejects(
    service.command(s, v.id, { ...input, value: "A2" }),
    /otro|otra/,
  );
  await assert.rejects(
    service.command(s, v.id, {
      action: "again",
      version: 0,
      requestId: randomUUID(),
    }),
    /cambió/,
  );
  service.close(s, v.id);
  await assert.rejects(step(v, "menu"), /terminó/);
});
test("nombre exige seleccionar y pagina sin aceptar identificadores fuera de la página", async (t) => {
  const { service, s, step } = fixture(t);
  let v = await service.create(s, { requestId: randomUUID() });
  v = await step(v, "clients");
  v = await step(v, "account");
  v = await step(v, "search", { value: "Cliente", searchBy: "name" });
  assert.equal(v.choices.total, 7);
  assert.equal(v.choices.items.length, 5);
  await assert.rejects(step(v, "select", { id: 7 }), /paso/);
  v = await step(v, "page", { page: 2 });
  v = await step(v, "select", { id: 7 });
  assert.equal(v.result.client.id, 7);
  assert.equal(v.result.account.overdueBalance, "300.00");
  const d = await service.detail(s, v.id, v.version, 1);
  assert.equal(d.movements.total, 0);
  v = await step(v, "again");
  await assert.rejects(service.detail(s, v.id, v.version - 1, 1), /cambió/);
  v = await step(v, "clients");
  v = await step(v, "information");
  v = await step(v, "search", { value: "30-12345678-9", searchBy: "cuit" });
  assert.equal(v.step, "result");
  assert.equal(v.result.client.id, 1);
  assert.equal(v.result.account, undefined);
});
test("stock presenta los tres locales y los errores conservan el paso para reintentar", async (t) => {
  const { service, s, step, repository } = fixture(t);
  let v = await service.create(s, { requestId: randomUUID() });
  v = await step(v, "products");
  v = await step(v, "stock");
  const product = repository.product;
  repository.product = async () => {
    throw new Error("connection failed");
  };
  await assert.rejects(step(v, "search", { value: "A1" }), /connection/);
  repository.product = product;
  v = await step(v, "search", { value: "A1" });
  assert.deepEqual(
    v.result.stocks.map((s) => s.level),
    ["Agotado", "Bajo mínimo", "Disponible"],
  );
  v = await step(v, "exit");
  assert.equal(v.step, "ended");
  assert.equal(v.result, undefined);
});
test("la consulta usa transacción READ ONLY, verifica el rol y libera la conexión", async () => {
  const statements = [],
    connection = {
      query: async (sql) => {
        statements.push(sql);
      },
      execute: async () => [[{ activo: 1, role: "Administrativo de ventas" }]],
      commit: async () => statements.push("commit"),
      rollback: async () => statements.push("rollback"),
      release: () => statements.push("release"),
    };
  const repo = new AssistantRepository(
    { pool: { getConnection: async () => connection } },
    {},
    {},
    { locals: [1, 2, 3] },
  );
  assert.equal(await repo.read(session(), async () => "ok"), "ok");
  assert.ok(statements.some((s) => s.includes("READ ONLY")));
  assert.equal(statements.at(-1), "release");
  await assert.rejects(
    repo.read(session(), async () => {
      throw new Error("failed");
    }),
    /failed/,
  );
  assert.ok(statements.includes("rollback"));
  connection.execute = async () => [
    [{ activo: 0, role: "Administrativo de ventas" }],
  ];
  await assert.rejects(
    repo.read(session(), async () => assert.fail("inactive")),
    /cuenta/,
  );
});
