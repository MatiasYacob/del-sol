// #==========# VALIDACIONES DE LA SOLICITUD; EJECUCIÓN EN GITHUB ACTIONS #==========#
import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
  retailCorrectionInput,
  canonicalRetailJson,
} from "../dist/sales/retail-corrections.validation.js";

test("minoristas: versión, motivo, forma estricta y dinero decimal en correcciones", () => {
  const base = {
    version: 0,
    cancel: false,
    reason: "Error de carga",
    requestId: randomUUID(),
    clientId: null,
    items: [
      { productId: 2, quantity: 1 },
      { productId: 1, quantity: 2, discount: "5" },
    ],
    payments: [{ amount: "100.25", method: "efectivo" }],
    note: " Corregido ",
  };
  const value = retailCorrectionInput(base);
  assert.deepEqual(
    value.items.map((l) => l.productId),
    [1, 2],
  );
  assert.equal(value.items[0].discount, "5.00");
  assert.equal(value.note, "Corregido");
  assert.equal(
    canonicalRetailJson({ b: 2, a: { d: 4, c: 3 } }),
    canonicalRetailJson({ a: { c: 3, d: 4 }, b: 2 }),
  );
  for (const extra of [
    { version: "0" },
    { version: -1 },
    { version: 2147483647 },
    { reason: " " },
    { cancel: "false" },
    { local: 2 },
    { date: "2026-10-15" },
    { previewToken: "fake" },
    { amount: "1.00" },
    { items: [{ productId: 1, quantity: 1, unitPrice: "0.01" }] },
    { items: [{ productId: 1, quantity: 0 }] },
    {
      items: [
        { productId: 1, quantity: 1 },
        { productId: 1, quantity: 2 },
      ],
    },
    { payments: [{ amount: 100, method: "efectivo" }] },
    { payments: [{ amount: "1.00", method: "desconocido" }] },
  ])
    assert.throws(() => retailCorrectionInput({ ...base, ...extra }));
});

test("minoristas: anular requiere motivo, sin líneas, cliente ni cobros encubiertos", () => {
  const base = {
    version: 3,
    cancel: true,
    reason: "Comprobante duplicado",
    tillId: 4,
    requestId: randomUUID(),
  };
  const result = retailCorrectionInput(base);
  assert.equal(result.cancel, true);
  assert.equal(result.version, 3);
  assert.deepEqual(result.payments, []);
  for (const extra of [
    { items: [] },
    { payments: [] },
    { clientId: null },
    { note: "" },
    { reason: "" },
  ])
    assert.throws(() => retailCorrectionInput({ ...base, ...extra }));
});
