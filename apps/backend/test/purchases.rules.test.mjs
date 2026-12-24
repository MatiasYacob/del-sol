import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
  orderInput,
  receiptInput,
  cancelInput,
  purchaseQuery,
} from "../dist/purchases/purchases.validation.js";
test("compras: contratos, rangos, líneas repetidas y fechas", () => {
  const base = {
    number: 1,
    supplierId: 1,
    date: "2020-01-01",
    items: [{ productId: 1, quantity: 3 }],
    requestId: randomUUID(),
  };
  assert.equal(orderInput(base).items[0].quantity, 3);
  for (const change of [
    { items: [] },
    {
      items: [
        { productId: 1, quantity: 1 },
        { productId: 1, quantity: 2 },
      ],
    },
    { items: [{ productId: 1, quantity: 1.5 }] },
    { number: 2147483648 },
    { date: "2020-02-30" },
    { requestId: "invalid" },
    { amount: "10" },
  ])
    assert.throws(() => orderInput({ ...base, ...change }));
  assert.throws(() => orderInput(base, true));
  assert.throws(() =>
    receiptInput({
      local: 1,
      date: "2020-01-01",
      reference: "R",
      items: [{ detailId: 1, quantity: 0 }],
      requestId: randomUUID(),
    }),
  );
  assert.throws(() =>
    cancelInput({ reason: "", version: 0, requestId: randomUUID() }),
  );
  assert.throws(() => purchaseQuery({ state: "invalid" }));
  assert.throws(() => purchaseQuery({ from: "2020-02-01", to: "2020-01-01" }));
});
