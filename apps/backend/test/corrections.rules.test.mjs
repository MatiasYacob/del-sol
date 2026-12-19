import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
  correctionInput,
  validateLedger,
} from "../dist/clients/corrections.validation.js";

test("correcciones: motivo, versión, importe y forma estricta de la anulación", () => {
  const base = {
    mode: "modify",
    expectedVersion: 0,
    reason: "Error de carga",
    requestId: randomUUID(),
    amount: "10.25",
  };
  assert.equal(correctionInput(base).amount, "10.25");
  for (const extra of [
    { reason: "" },
    { expectedVersion: -1 },
    { expectedVersion: "0" },
    { mode: ["modify"] },
    { amount: "0" },
    { method: ["efectivo"] },
    { otro: "dato" },
  ])
    assert.throws(() => correctionInput({ ...base, ...extra }));
  assert.throws(() => correctionInput({ ...base, mode: "cancel" }));
  const { amount, ...cancel } = base;
  assert.equal(correctionInput({ ...cancel, mode: "cancel" }).mode, "cancel");
});

test("correcciones: un pago no se puede respaldar con una venta posterior", () => {
  const rows = [
    { id: 1, dateMs: 1, amount: "100.00", payment: false, cancelled: true },
    { id: 2, dateMs: 2, amount: "50.00", payment: true, cancelled: false },
    { id: 3, dateMs: 3, amount: "200.00", payment: false, cancelled: false },
  ];
  assert.throws(() => validateLedger(rows, "150.00"));
  assert.doesNotThrow(() =>
    validateLedger(
      rows.map((row) => ({ ...row, cancelled: row.id === 2 })),
      "300.00",
    ),
  );
  assert.throws(() =>
    validateLedger(
      [{ id: 1, dateMs: 1, amount: "10.00", payment: false, cancelled: false }],
      "9.00",
    ),
  );
});
