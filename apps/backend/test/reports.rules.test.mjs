import test from "node:test";
import assert from "node:assert/strict";
import ExcelJS from "exceljs";
import {
  reportQuery,
  reportKind,
  argentinaBounds,
} from "../dist/reports/reports.validation.js";
import { ReportsService, excelValue } from "../dist/reports/reports.service.js";
import { reportCharts } from "../dist/reports/reports.charts.js";
test("gráficos: devoluciones negativas, precisión y proporciones de deuda", () => {
  const sales = reportCharts("ventas", [
    { date: "2026-01-01", net: "100.25", sales: "100.25", returns: "0.00" },
    { date: "2026-01-01", net: "-150.00", sales: "0.00", returns: "150.00" },
  ]);
  assert.deepEqual(sales[0].points, [{ label: "2026-01-01", value: "-49.75" }]);
  const debts = reportCharts("deudas-clientes", [
    { balance: "99999999999999999999.99", overdue: "0.01" },
  ]);
  assert.equal(debts[0].points[1].value, "99999999999999999999.98");
  assert.deepEqual(reportCharts("stock", []), []);
  const stock = reportCharts("stock", [
    { level: "Agotado" },
    { level: "Disponible" },
    { level: "Disponible" },
  ]);
  assert.equal(
    stock[0].points.find((p) => p.label === "Disponible").value,
    "2",
  );
});
test("reportes: filtros coherentes y límites de fechas argentinos", () => {
  assert.throws(() => reportKind("sql"));
  assert.throws(() => reportQuery("stock", { from: "2020-01-01" }));
  assert.throws(() => reportQuery("deudas-clientes", { local: "1" }));
  assert.throws(() => reportQuery("deudas-proveedores", { zone: "A" }));
  assert.throws(() => reportQuery("ventas", { ranking: "none" }));
  assert.throws(() => reportQuery("ventas", { from: "2020-02-30" }));
  assert.throws(() =>
    reportQuery("ventas", { from: "2020-02-01", to: "2020-01-01" }),
  );
  assert.throws(() => reportQuery("ventas", { pageSize: 1000 }));
  assert.deepEqual(argentinaBounds("2020-01-01", "2020-01-01"), {
    from: Date.parse("2020-01-01T03:00:00Z"),
    to: Date.parse("2020-01-02T03:00:00Z"),
  });
  assert.equal(reportQuery("ventas", { all: "true" }).all, true);
});
test("reportes Excel: importes exactos, números seguros y texto sin fórmulas", async () => {
  assert.equal(
    excelValue("99999999999999999999.99", "money"),
    "99999999999999999999.99",
  );
  assert.equal(excelValue("123.45", "money"), 123.45);
  assert.equal(excelValue("-0.01", "money"), -0.01);
  assert.equal(
    excelValue("999999999999999999", "integer"),
    "999999999999999999",
  );
  const service = new ReportsService({});
  const data = {
    kind: "ventas",
    title: "Prueba",
    basis: "Valores actuales",
    asOf: "2026-01-01T12:00:00Z",
    filters: reportQuery("ventas", {}),
    columns: [
      { key: "name", label: "Nombre", type: "text" },
      { key: "amount", label: "Monto", type: "money" },
    ],
    items: [
      {
        name: '=HYPERLINK("https://example.invalid")',
        amount: "99999999999999999999.99",
      },
    ],
    total: 1,
    summary: [
      { label: "Total", value: "99999999999999999999.99", type: "money" },
    ],
    page: 1,
    pageSize: 10,
  };
  const buffer = await service.workbook(data),
    book = new ExcelJS.Workbook();
  await book.xlsx.load(buffer);
  assert.equal(book.worksheets.length, 2);
  assert.equal(book.worksheets[0].getCell("A6").value, data.items[0].name);
  assert.equal(book.worksheets[0].getCell("A6").formula, undefined);
  assert.equal(book.worksheets[0].getCell("B6").value, data.items[0].amount);
  assert.equal(book.worksheets[1].getCell("B2").value, data.items[0].amount);
});
