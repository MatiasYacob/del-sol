export type ReportKind =
  | "ventas"
  | "productos"
  | "deudas-clientes"
  | "deudas-proveedores"
  | "stock"
  | "compras";
export type Column = {
  key: string;
  label: string;
  type: "text" | "money" | "integer" | "date";
};
export type ReportRow = Record<string, string | number | null>;
export type ReportChart = {
  title: string;
  kind: "bar" | "line" | "donut";
  unit: "money" | "integer";
  points: { label: string; value: string }[];
};
export type ReportData = {
  kind: ReportKind;
  title: string;
  basis: string;
  asOf: string;
  filters: Record<string, string | number | boolean | null>;
  columns: Column[];
  items: ReportRow[];
  total: number;
  charts: ReportChart[];
  summary: { label: string; value: string; type: "money" | "integer" }[];
  page: number;
  pageSize: number;
};
export type ReportFilters = {
  search: string;
  from: string;
  to: string;
  local: string;
  mode: string;
  state: string;
  ranking: string;
  zone: string;
};
export const REPORTS: { kind: ReportKind; title: string; private?: boolean }[] =
  [
    { kind: "ventas", title: "Ventas del período" },
    { kind: "productos", title: "Productos más y menos vendidos" },
    { kind: "deudas-clientes", title: "Deudas de clientes" },
    {
      kind: "deudas-proveedores",
      title: "Deudas a proveedores",
      private: true,
    },
    { kind: "stock", title: "Stock actual por local" },
    { kind: "compras", title: "Seguimiento de compras", private: true },
  ];
export const periodReport = (kind: ReportKind) =>
  ["ventas", "productos", "compras"].includes(kind);
export function defaultFilters(kind: ReportKind): ReportFilters {
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Argentina/Buenos_Aires",
  }).format(new Date());
  return {
    search: "",
    from: periodReport(kind) ? today.slice(0, 7) + "-01" : "",
    to: periodReport(kind) ? today : "",
    local: "",
    mode: "all",
    state: "all",
    ranking: "top",
    zone: "",
  };
}
export const stateOptions: Partial<Record<ReportKind, [string, string][]>> = {
  "deudas-clientes": [
    ["pending", "Con deuda"],
    ["overdue", "Con saldo vencido"],
    ["clear", "Saldo cero"],
  ],
  "deudas-proveedores": [
    ["pending", "Con deuda"],
    ["overdue", "Con deuda vencida"],
    ["credit", "Con saldo a favor"],
    ["clear", "Saldo cero"],
  ],
  stock: [
    ["low", "Bajo mínimo"],
    ["out", "Agotados"],
    ["ok", "Disponibles"],
  ],
  compras: [
    ["pending", "Pendientes"],
    ["partial", "Parciales"],
    ["received", "Recibidas"],
    ["cancelled", "Anuladas"],
  ],
};
