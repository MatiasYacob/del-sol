import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
  quoteInput,
  quoteCancel,
  quoteQuery,
} from "../dist/quotes/quotes.validation.js";
test("presupuestos: contratos, destinatario, vigencia y dinero protegido", () => {
  const body = {
    kind: "retail",
    recipientName: "Consumidor de prueba",
    clientId: null,
    local: 1,
    date: "2020-01-01",
    validUntil: null,
    items: [{ productId: 1, quantity: 2, discount: "5.00" }],
    requestId: randomUUID(),
  };
  assert.equal(quoteInput(body).items[0].quantity, 2);
  for (const patch of [
    { kind: "other" },
    { kind: "wholesale" },
    { recipientName: "" },
    { validUntil: "2019-12-31" },
    { date: "2020-02-30" },
    { local: 2147483648 },
    { items: [] },
    { items: [{ productId: 1, quantity: 1, unitPrice: "0.01" }] },
    { items: [{ productId: 1, quantity: 1, discount: "100.00" }] },
    {
      items: [
        { productId: 1, quantity: 1 },
        { productId: 1, quantity: 2 },
      ],
    },
    { requestId: "bad" },
    { total: "0.01" },
  ])
    assert.throws(() => quoteInput({ ...body, ...patch }));
  assert.throws(() => quoteInput(body, true));
  assert.throws(() =>
    quoteCancel({ reason: "", version: 0, requestId: randomUUID() }),
  );
  assert.throws(() => quoteQuery({ state: "bad" }));
  assert.throws(() => quoteQuery({ from: "2020-02-01", to: "2020-01-01" }));
});
