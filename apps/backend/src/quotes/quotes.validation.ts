// #==========# PRESUPUESTOS SIN EFECTOS FINANCIEROS O DE STOCK #==========#
import { BadRequestException } from "@nestjs/common";
import { objectBody, idValue, text } from "../administration/validation.js";
import { integer } from "../products/products.validation.js";
import { saleLines, uuid, optionalText } from "../sales/commerce.validation.js";
import { supplierDate } from "../suppliers/suppliers.validation.js";
export const QUOTE_ROLES = [
  "administrador_sistema",
  "administrativo_general",
  "administrativo_ventas",
];
export function quoteInput(body: unknown, edit = false) {
  const q = objectBody(body, [
    "kind",
    "clientId",
    "recipientName",
    "address",
    "cuit",
    "local",
    "date",
    "validUntil",
    "note",
    "items",
    "requestId",
    ...(edit ? ["version"] : []),
  ]);
  if (q.kind !== "retail" && q.kind !== "wholesale")
    throw new BadRequestException("Seleccioná minorista o mayorista.");
  const clientId =
    q.clientId === null || q.clientId === undefined
      ? null
      : idValue(q.clientId);
  if (q.kind === "wholesale" && clientId === null)
    throw new BadRequestException(
      "El presupuesto mayorista requiere un cliente.",
    );
  const date = supplierDate(q.date, "Fecha"),
    validUntil =
      q.validUntil === null || q.validUntil === "" || q.validUntil === undefined
        ? null
        : supplierDate(q.validUntil, "Vigencia", true);
  if (validUntil && validUntil < date)
    throw new BadRequestException(
      "El vencimiento no puede ser anterior al presupuesto.",
    );
  const cuit =
    q.cuit === null || q.cuit === undefined || q.cuit === ""
      ? null
      : text(q.cuit, "CUIT", 19);
  if (cuit && !/^\d{1,19}$/.test(cuit))
    throw new BadRequestException("CUIT: solo números.");
  return {
    kind: q.kind,
    clientId,
    recipientName:
      clientId === null ? text(q.recipientName, "Destinatario", 50) : "",
    address: clientId === null ? optionalText(q.address, "Dirección", 50) : "",
    cuit: clientId === null ? cuit : null,
    local: idValue(q.local),
    date,
    validUntil,
    note: optionalText(q.note, "Observación", 250),
    items: saleLines(q.items),
    requestId: uuid(q.requestId),
    version: edit ? integer(q.version, "Versión", true) : 0,
  };
}
export function quoteCancel(body: unknown) {
  const q = objectBody(body, ["reason", "version", "requestId"]);
  return {
    reason: text(q.reason, "Motivo", 250),
    version: integer(q.version, "Versión", true),
    requestId: uuid(q.requestId),
  };
}
export function quoteQuery(raw: Record<string, unknown>) {
  const q = objectBody(raw, [
    "search",
    "state",
    "kind",
    "from",
    "to",
    "page",
    "pageSize",
  ]);
  const state = q.state ?? "all",
    kind = q.kind ?? "all";
  if (
    !["all", "active", "expired", "cancelled"].includes(String(state)) ||
    !["all", "retail", "wholesale"].includes(String(kind))
  )
    throw new BadRequestException("Filtro inválido.");
  const from = q.from ? supplierDate(q.from, "Desde", true) : "",
    to = q.to ? supplierDate(q.to, "Hasta", true) : "";
  if (from && to && from > to)
    throw new BadRequestException("Rango de fechas inválido.");
  return {
    search:
      q.search === undefined || q.search === ""
        ? ""
        : text(q.search, "Búsqueda", 100),
    state: String(state),
    kind: String(kind),
    from,
    to,
    page: integer(q.page ?? 1, "Página"),
    pageSize: Math.min(50, integer(q.pageSize ?? 10, "Tamaño de página")),
  };
}
