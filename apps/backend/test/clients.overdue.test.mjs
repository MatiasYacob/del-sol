import test from "node:test";
import assert from "node:assert/strict";
import { overdueStatus } from "../dist/clients/clients.overdue.js";
import { ClientsRepository } from "../dist/clients/clients.repository.js";
import { clientQuery } from "../dist/clients/clients.validation.js";
const day = 86400000;
const now = Date.UTC(2026, 11, 19);
const charge = (amount, age, id = 1) => ({
  amount,
  dateMs: now - age * day,
  id,
});

test("clientes: pago parcial conserva la antigüedad de la deuda pendiente", () => {
  const result = overdueStatus(
    "32500.50",
    [charge("45000.75", 45)],
    "12500.25",
    now,
  );
  assert.equal(result.overdueBalance, "32500.50");
  assert.equal(result.debtAgeDays, 45);
  assert.equal(result.daysUntilNextDue, null);
});
test("clientes: FIFO cancela deuda vieja antes de la reciente y vence solo el remanente antiguo", () => {
  const charges = [charge("200.00", 10, 2), charge("100.00", 45)];
  const partial = overdueStatus("250.00", charges, "50.00", now);
  assert.equal(partial.overdueBalance, "50.00");
  assert.equal(partial.daysUntilNextDue, 20);
  assert.equal(partial.nextDueAmount, "200.00");
  assert.equal(partial.oldestDebtAt, new Date(now - 45 * day).toISOString());
  const paidOld = overdueStatus("150.00", charges, "150.00", now);
  assert.equal(paidOld.overdueBalance, "0.00");
  assert.equal(paidOld.oldestDebtAt, new Date(now - 10 * day).toISOString());
  assert.equal(paidOld.daysUntilNextDue, 20);
  assert.equal(paidOld.nextDueAmount, "150.00");
});
test("clientes: estrictamente más de 30 días; vencimiento de hoy y fracciones de día", () => {
  assert.equal(
    overdueStatus("0.01", [charge("0.01", 30)], "0.00", now).overdue,
    false,
  );
  assert.equal(
    overdueStatus("0.01", [charge("0.01", 30)], "0.00", now).daysUntilNextDue,
    0,
  );
  assert.equal(
    overdueStatus("0.01", [charge("0.01", 30)], "0.00", now + 1).overdue,
    true,
  );
  assert.equal(
    overdueStatus("100.00", [charge("100.00", 29.5)], "0.00", now)
      .daysUntilNextDue,
    1,
  );
  assert.equal(
    overdueStatus("100.00", [charge("100.00", 0)], "0.00", now)
      .daysUntilNextDue,
    30,
  );
});
test("clientes: liquidar un cargo mueve el próximo vencimiento al siguiente", () => {
  const result = overdueStatus(
    "200.00",
    [charge("100.00", 20), charge("200.00", 5, 2)],
    "100.00",
    now,
  );
  assert.equal(result.daysUntilNextDue, 25);
  assert.equal(result.nextDueAmount, "200.00");
  assert.equal(result.nextDueAt, new Date(now + 25 * day).toISOString());
  const cleared = overdueStatus("0.00", [charge("100.00", 5)], "100.00", now);
  assert.equal(cleared.daysUntilNextDue, null);
  assert.equal(cleared.nextDueAt, null);
  assert.equal(cleared.nextDueAmount, null);
  assert.equal(cleared.overdueBalance, "0.00");
});

test("clientes: el próximo importe agrupa solo cargos del mismo vencimiento", () => {
  const result = overdueStatus(
    "180.70",
    [charge("100.25", 20), charge("50.25", 20, 2), charge("80.20", 5, 3)],
    "50.00",
    now,
  );
  assert.equal(result.nextDueAmount, "100.50");
  assert.equal(result.daysUntilNextDue, 10);
});
test("clientes: DECIMAL exacto, sin sobrepasar saldo ni inventar fechas", () => {
  assert.equal(
    overdueStatus(
      "99999999999999999999.98",
      [charge("99999999999999999999.99", 45)],
      "0.01",
      now,
    ).overdueBalance,
    "99999999999999999999.98",
  );
  assert.equal(
    overdueStatus("2.00", [charge("10.00", 45)], "0.00", now).overdueBalance,
    "2.00",
  );
  const unknown = overdueStatus("100.00", [], "0.00", now);
  assert.equal(unknown.overdue, false);
  assert.equal(unknown.oldestDebtAt, null);
  assert.equal(unknown.daysUntilNextDue, null);
});
test("clientes: filtro vencido estricto y normalización del listado", async () => {
  assert.equal(clientQuery({ debt: "overdue" }).debt, "overdue");
  assert.throws(() => clientQuery({ debt: "otro" }));
  const pool = {
    query: async (sql) =>
      sql.includes("COUNT(*)")
        ? [[{ total: 1 }]]
        : [
            [
              {
                id: 1,
                accountId: 1,
                active: 1,
                balance: "100.50",
                debtCharges: JSON.stringify([
                  { amount: "150.75", dateMs: Date.now() - 45 * day, id: 1 },
                ]),
                totalPaid: "50.25",
              },
            ],
          ],
  };
  const result = await new ClientsRepository({ pool }).list(
    clientQuery({ debt: "overdue" }),
  );
  assert.equal(result.items[0].overdueBalance, "100.50");
  assert.equal("debtCharges" in result.items[0], false);
});
