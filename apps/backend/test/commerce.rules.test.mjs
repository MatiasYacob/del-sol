import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
  discount,
  lineAmounts,
  retailInput,
  returnInput,
  businessQuery,
  assertTotal,
} from "../dist/sales/commerce.validation.js";
test("comercio: descuentos DECIMAL originales y redondeo monetario a centavos", () => {
  assert.equal(discount("5"), "5.00");
  assert.equal(discount("99.99"), "99.99");
  for (const value of ["100.00", "-1", "1e1", 10, null, ["1"]])
    assert.throws(() => discount(value));
  assert.deepEqual(lineAmounts("100.25", 3, "5.00"), {
    total: "285.71",
    totalDiscount: "15.04",
    discount: "5.00",
  });
  assert.equal(lineAmounts("120.35", 2, "10.00").total, "216.63");
  assert.throws(() => lineAmounts("0.01", 1, "99.99"));
  assert.equal(
    lineAmounts("99999999999999999999.99", 1).total,
    "99999999999999999999.99",
  );
});
test("comercio: cobros divididos exactos y cantidades, precios y filtros estrictos", () => {
  assert.doesNotThrow(() =>
    assertTotal([{ amount: "100.00" }, { amount: "116.63" }], "216.63"),
  );
  assert.throws(() => assertTotal([{ amount: "216.62" }], "216.63"));
  const body = {
    local: 1,
    tillId: 1,
    items: [{ productId: 1, quantity: 1 }],
    payments: [{ amount: "1.00", method: "efectivo" }],
    requestId: randomUUID(),
  };
  assert.equal(retailInput(body).clientId, null);
  assert.throws(() => retailInput({ ...body, amount: "1.00" }));
  assert.throws(() =>
    retailInput({
      ...body,
      items: [{ productId: 1, quantity: 1, unitPrice: "0.01" }],
    }),
  );
  assert.throws(() =>
    retailInput({ ...body, payments: [{ amount: 1, method: "efectivo" }] }),
  );
  assert.throws(() => businessQuery({ state: ["all"] }));
  assert.throws(() =>
    returnInput({
      kind: "retail",
      saleId: 1,
      items: [{ detailId: 1, quantity: 1, restock: "true" }],
      reason: "Prueba",
      requestId: randomUUID(),
    }),
  );
});

import { retailRemittanceNumber } from "../dist/sales/retail-remittance.js";
test("remito minorista: serie estable y sin truncar identificadores grandes", () => {
  assert.equal(retailRemittanceNumber(12), "MIN-00000012");
  assert.equal(retailRemittanceNumber(2147483647), "MIN-2147483647");
});
