// #==========# FILTROS DIFERENTES PARA MOVIMIENTOS Y SALDOS ACTUALES #==========#
import { BadRequestException } from "@nestjs/common";
import { idValue, objectBody, text } from "../administration/validation.js";
import { supplierDate } from "../suppliers/suppliers.validation.js";
export const REPORT_KINDS = [
  "ventas",
  "productos",
  "deudas-clientes",
  "deudas-proveedores",
  "stock",
  "compras",
] as const;
export type ReportKind = (typeof REPORT_KINDS)[number];
export const REPORT_ROLES = [
  "administrador_sistema",
  "administrativo_general",
  "administrativo_ventas",
];
export function reportKind(value: string): ReportKind {
  if (!(REPORT_KINDS as readonly string[]).includes(value))
    throw new BadRequestException("Reporte desconocido.");
  return value as ReportKind;
}
export function reportQuery(kind: ReportKind, raw: Record<string, unknown>) {
  const q = objectBody(raw, [
    "search",
    "from",
    "to",
    "local",
    "mode",
    "state",
    "ranking",
    "zone",
    "page",
    "pageSize",
    "all",
  ]);
  const str = (v: unknown, max = 100) =>
    v === undefined || v === "" ? "" : text(v, "Filtro", max);
  const from = q.from ? supplierDate(q.from, "Desde", true) : "",
    to = q.to ? supplierDate(q.to, "Hasta", true) : "";
  if (from && to && from > to)
    throw new BadRequestException("El rango de fechas es inválido.");
  const mode = str(q.mode) || "all",
    state = str(q.state) || "all",
    ranking = str(q.ranking) || "top",
    zone = str(q.zone, 50),
    local = q.local === undefined || q.local === "" ? null : idValue(q.local);
  if (
    !["all", "retail", "wholesale"].includes(mode) ||
    !["top", "bottom", "none"].includes(ranking)
  )
    throw new BadRequestException("Filtro de modalidad o ranking inválido.");
  const states: Record<ReportKind, string[]> = {
    ventas: ["all"],
    productos: ["all"],
    "deudas-clientes": ["all", "pending", "overdue", "clear"],
    "deudas-proveedores": ["all", "pending", "overdue", "credit", "clear"],
    stock: ["all", "low", "out", "ok"],
    compras: ["all", "pending", "partial", "received", "cancelled"],
  };
  if (!states[kind].includes(state))
    throw new BadRequestException("Estado inválido para este reporte.");
  if (
    ["deudas-clientes", "deudas-proveedores", "stock"].includes(kind) &&
    (from || to)
  )
    throw new BadRequestException(
      "Este reporte muestra valores actuales; no admite un corte histórico por fecha.",
    );
  if (
    ["deudas-clientes", "deudas-proveedores", "compras"].includes(kind) &&
    local !== null
  )
    throw new BadRequestException("Este reporte no tiene saldo por local.");
  if (!["ventas", "productos"].includes(kind) && mode !== "all")
    throw new BadRequestException(
      "La modalidad no corresponde a este reporte.",
    );
  if (kind !== "productos" && ranking !== "top")
    throw new BadRequestException(
      "El ranking corresponde al reporte de productos.",
    );
  if (kind !== "deudas-clientes" && zone)
    throw new BadRequestException(
      "La zona corresponde al reporte de clientes.",
    );
  if (q.all !== undefined && !["true", "false"].includes(String(q.all)))
    throw new BadRequestException("Alcance de exportación inválido.");
  const page = idValue(q.page ?? 1),
    pageSize = idValue(q.pageSize ?? 10);
  if (page > 1000000 || pageSize > 50)
    throw new BadRequestException("Paginación fuera de rango.");
  return {
    search: str(q.search),
    from,
    to,
    local,
    mode,
    state,
    ranking,
    zone,
    page,
    pageSize,
    all: q.all === "true",
  };
}
export type ReportQuery = ReturnType<typeof reportQuery>;
export function argentinaBounds(from: string, to: string) {
  const boundary = (v: string, next = false) => {
    if (!v) return null;
    const d = new Date(v + "T03:00:00Z");
    if (next) d.setUTCDate(d.getUTCDate() + 1);
    return d.getTime();
  };
  return { from: boundary(from), to: boundary(to, true) };
}
