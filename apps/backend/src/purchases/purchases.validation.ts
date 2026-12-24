// #==========# CONTRATOS ACOTADOS DEL MODELO ORIGINAL #==========#
import { BadRequestException } from "@nestjs/common";
import { idValue, objectBody, text } from "../administration/validation.js";
import { integer } from "../products/products.validation.js";
import { supplierDate } from "../suppliers/suppliers.validation.js";
export const PURCHASE_ROLES = [
  "administrador_sistema",
  "administrativo_general",
];
export function requestId(value: unknown) {
  if (
    typeof value !== "string" ||
    !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(
      value,
    )
  )
    throw new BadRequestException(
      "Se requiere un UUID v4 para evitar duplicados.",
    );
  return value.toLowerCase();
}
function lines<K extends "productId" | "detailId">(value: unknown, key: K) {
  if (!Array.isArray(value) || !value.length || value.length > 100)
    throw new BadRequestException("Ingresá entre uno y cien productos.");
  const result = value.map((line) => {
    const q = objectBody(line, [key, "quantity"]);
    return {
      [key]: idValue(q[key]),
      quantity: integer(q.quantity, "Cantidad"),
    } as Record<K, number> & { quantity: number };
  });
  if (new Set(result.map((r) => r[key])).size !== result.length)
    throw new BadRequestException("No repitas un producto o línea.");
  return result.sort((a, b) => Number(a[key]) - Number(b[key]));
}
export function orderInput(body: unknown, edit = false) {
  const q = objectBody(body, [
    "supplierId",
    "number",
    "date",
    "items",
    "requestId",
    ...(edit ? ["version"] : []),
  ]);
  return {
    supplierId: idValue(q.supplierId),
    number: integer(q.number, "Número de orden"),
    date: supplierDate(q.date, "Fecha del pedido"),
    items: lines(q.items, "productId"),
    requestId: requestId(q.requestId),
    version: edit ? integer(q.version, "Versión", true) : 0,
  };
}
export function receiptInput(body: unknown) {
  const q = objectBody(body, [
    "local",
    "date",
    "reference",
    "note",
    "invoiceId",
    "items",
    "requestId",
  ]);
  return {
    local: integer(q.local, "Local"),
    date: supplierDate(q.date, "Fecha de recepción"),
    reference: text(q.reference, "Comprobante", 50),
    note:
      q.note === "" || q.note === undefined
        ? ""
        : text(q.note, "Observación", 250),
    invoiceId:
      q.invoiceId === null || q.invoiceId === undefined
        ? null
        : idValue(q.invoiceId),
    items: lines(q.items, "detailId"),
    requestId: requestId(q.requestId),
  };
}
export function cancelInput(body: unknown) {
  const q = objectBody(body, ["reason", "version", "requestId"]);
  return {
    reason: text(q.reason, "Motivo", 250),
    version: integer(q.version, "Versión", true),
    requestId: requestId(q.requestId),
  };
}
export function invoiceInput(body: unknown) {
  const q = objectBody(body, ["invoiceId", "requestId"]);
  return { invoiceId: idValue(q.invoiceId), requestId: requestId(q.requestId) };
}
export function purchaseQuery(raw: Record<string, unknown>) {
  const q = objectBody(raw, [
    "search",
    "state",
    "page",
    "pageSize",
    "from",
    "to",
  ]);
  const state = q.state ?? "all";
  if (
    !["all", "pending", "partial", "received", "cancelled"].includes(
      String(state),
    )
  )
    throw new BadRequestException("Estado inválido.");
  const from = q.from ? supplierDate(q.from, "Desde", true) : "",
    to = q.to ? supplierDate(q.to, "Hasta", true) : "";
  if (from && to && from > to)
    throw new BadRequestException("El rango de fechas es inválido.");
  return {
    search:
      q.search === undefined || q.search === ""
        ? ""
        : text(q.search, "Búsqueda", 100),
    state: String(state),
    from,
    to,
    page: integer(q.page ?? 1, "Página"),
    pageSize: Math.min(50, integer(q.pageSize ?? 10, "Tamaño de página")),
  };
}
