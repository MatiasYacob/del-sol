// #==========# GRÁFICOS DEL CONJUNTO COMPLETO, ANTES DE PAGINAR #==========#
import {
  supplierAmount,
  supplierCents,
} from "../suppliers/suppliers.validation.js";
import type { ReportKind } from "./reports.validation.js";
import type { ReportRow } from "./reports.types.js";
export type ReportChart = {
  title: string;
  kind: "bar" | "line" | "donut";
  unit: "money" | "integer";
  points: { label: string; value: string }[];
};
export function reportCharts(
  kind: ReportKind,
  rows: ReportRow[],
): ReportChart[] {
  if (!rows.length) return [];
  const sum = (key: string) =>
    rows.reduce((n, r) => n + supplierCents(String(r[key] ?? "0.00")), 0n);
  const debtChart = (key: string): ReportChart => {
    const debt = sum(key),
      overdue = sum("overdue");
    return {
      title: "Composición de la deuda actual",
      kind: "donut",
      unit: "money",
      points: [
        { label: "Vencida", value: supplierAmount(overdue) },
        {
          label: "Por vencer",
          value: supplierAmount(debt > overdue ? debt - overdue : 0n),
        },
      ],
    };
  };
  if (kind === "deudas-clientes") return [debtChart("balance")];
  if (kind === "deudas-proveedores")
    return [
      debtChart("debt"),
      {
        title: "Deuda y saldo a favor (separados)",
        kind: "bar",
        unit: "money",
        points: [
          { label: "Deuda", value: supplierAmount(sum("debt")) },
          { label: "Saldo a favor", value: supplierAmount(sum("credit")) },
        ],
      },
    ];
  if (kind === "productos")
    return [
      {
        title: "Unidades netas · primeros 10 del ranking seleccionado",
        kind: "bar",
        unit: "integer",
        points: rows
          .slice(0, 10)
          .map((r) => ({
            label: `${r.code} · ${r.name}`,
            value: String(r.net),
          })),
      },
    ];
  if (kind === "ventas") {
    const dates = new Map<string, bigint>();
    for (const row of rows) {
      const date = String(row.date);
      dates.set(date, (dates.get(date) ?? 0n) + supplierCents(String(row.net)));
    }
    return [
      {
        title:
          "Ventas netas por día con actividad (descontadas las devoluciones)",
        kind: "line",
        unit: "money",
        points: [...dates]
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([label, value]) => ({ label, value: supplierAmount(value) })),
      },
      {
        title: "Ventas y devoluciones del período",
        kind: "bar",
        unit: "money",
        points: [
          { label: "Ventas", value: supplierAmount(sum("sales")) },
          { label: "Devoluciones", value: supplierAmount(sum("returns")) },
        ],
      },
    ];
  }
  const key = kind === "stock" ? "level" : "state";
  const groups = new Map<string, bigint>();
  for (const row of rows) {
    const label = String(row[key]);
    groups.set(label, (groups.get(label) ?? 0n) + 1n);
  }
  return [
    {
      title:
        kind === "stock"
          ? "Registros de producto y local por nivel de stock"
          : "Órdenes de compra por estado",
      kind: "donut",
      unit: "integer",
      points: [...groups].map(([label, value]) => ({
        label,
        value: String(value),
      })),
    },
  ];
}
