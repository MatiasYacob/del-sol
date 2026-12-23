// #==========# VALIDACIONES DE PROVEEDORES Y PRECISIÓN DE SALDOS A FAVOR #==========#
import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
  supplierInput,
  supplierFinancial,
  supplierQuery,
  supplierCents,
  supplierAmount,
  supplierDate,
} from "../dist/suppliers/suppliers.validation.js";
test("proveedores: conserva longitudes y campos originales; fechas y filtros estrictos", () => {
  const contact = { name: "Proveedor", address: "Test 100" };
  assert.deepEqual(supplierInput(contact), {
    name: "Proveedor",
    address: "Test 100",
    cuit: null,
    phone: null,
    email: null,
    contact: null,
  });
  for (const extra of [
    { name: "x".repeat(51) },
    { address: "" },
    { cuit: 123 },
    { cuit: "9223372036854775808" },
    { email: "incorrecto" },
    { balance: "100.00" },
    { active: false },
  ])
    assert.throws(() => supplierInput({ ...contact, ...extra }));
  for (const q of [
    { active: ["true"] },
    { debt: ["overdue"] },
    { pageSize: 51 },
    { from: "2026-02-30" },
    { kind: "otro" },
    { search: ["nombre"] },
  ])
    assert.throws(() => supplierQuery(q, true));
  assert.throws(() => supplierDate("2026-02-30"));
  assert.throws(() => supplierDate("9999-01-01"));
  assert.equal(supplierDate("2024-02-29"), "2024-02-29");
  const invoice = {
    number: "0001-00000001",
    amount: "0.50",
    date: "2026-01-01",
    dueDate: "2026-02-01",
    requestId: randomUUID(),
  };
  assert.equal(supplierFinancial(invoice, "invoice").amount, "0.50");
  assert.throws(() =>
    supplierFinancial({ ...invoice, dueDate: "2025-12-31" }, "invoice"),
  );
  assert.throws(() =>
    supplierFinancial({ ...invoice, number: "x".repeat(14) }, "invoice"),
  );
  assert.throws(() =>
    supplierFinancial({ ...invoice, amount: 0.5 }, "invoice"),
  );
  assert.throws(() =>
    supplierFinancial({ ...invoice, requestId: "duplicado" }, "invoice"),
  );
  assert.throws(() =>
    supplierFinancial(
      {
        receipt: 1,
        amount: "1.00",
        date: "2026-01-01",
        method: "__proto__",
        requestId: randomUUID(),
      },
      "payment",
    ),
  );
});
test("proveedores: DECIMAL firmado exacto, incluido crédito menor que un peso", () => {
  for (const value of [
    "0.00",
    "0.01",
    "-0.01",
    "-0.50",
    "1.23",
    "-1.23",
    "99999999999999999999.99",
    "-99999999999999999999.99",
  ])
    assert.equal(supplierAmount(supplierCents(value)), value);
  assert.equal(
    supplierAmount(supplierCents("0.01") - supplierCents("0.51")),
    "-0.50",
  );
});
