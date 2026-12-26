import type { ReportKind, ReportQuery } from "./reports.validation.js";
import type { ReportChart } from "./reports.charts.js";
export type ReportColumn = {
  key: string;
  label: string;
  type: "text" | "money" | "integer" | "date";
};
export type ReportRow = Record<string, string | number | null>;
export type ReportData = {
  kind: ReportKind;
  title: string;
  basis: string;
  asOf: string;
  filters: ReportQuery;
  columns: ReportColumn[];
  items: ReportRow[];
  total: number;
  charts: ReportChart[];
  summary: { label: string; value: string; type: "money" | "integer" }[];
  page: number;
  pageSize: number;
};
