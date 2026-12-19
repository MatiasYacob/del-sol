// #==========# DINERO EXACTO, DESCUENTOS Y COBROS DIVIDIDOS #==========#
import { BadRequestException, ConflictException } from "@nestjs/common";
import { objectBody, idValue, text } from "../administration/validation.js";
import { auditQuery } from "../audit/audit.query.js";
import { money } from "../products/products.validation.js";
import {
  cents,
  amountString,
  PAYMENT_METHODS,
} from "../clients/clients.validation.js";
export const optionalText = (v: unknown, label: string, max: number) =>
  v === undefined || v === "" ? "" : text(v, label, max);
export function uuid(v: unknown) {
  if (
    typeof v !== "string" ||
    !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(
      v,
    )
  )
    throw new BadRequestException("Se requiere un UUID v4 por operación.");
  return v.toLowerCase();
}
export function monetary(v: unknown, zero = false) {
  const value = money(v);
  if (value === null || (!zero && cents(value) <= 0n))
    throw new BadRequestException(
      "Ingresá un importe decimal válido como texto.",
    );
  return value;
}
export function discount(v: unknown) {
  if (v === undefined) return "0.00";
  if (typeof v !== "string" || !/^\d{1,2}(\.\d{1,2})?$/.test(v))
    throw new BadRequestException(
      "El descuento debe estar entre 0 y 99,99 por ciento.",
    );
  return amountString(cents(v));
}
export function lineAmounts(price: string, quantity: number, percent = "0.00") {
  const gross = cents(price) * BigInt(quantity),
    off = (gross * cents(percent) + 5000n) / 10000n,
    net = gross - off;
  if (net <= 0n || gross > 9999999999999999999999n)
    throw new ConflictException("El importe del producto está fuera de rango.");
  return {
    total: amountString(net),
    totalDiscount: amountString(off),
    discount: percent,
  };
}
export function saleLines(v: unknown) {
  if (!Array.isArray(v) || !v.length || v.length > 50)
    throw new BadRequestException("Elegí entre 1 y 50 productos.");
  const items = v
    .map((raw) => {
      const q = objectBody(raw, ["productId", "quantity", "discount"]);
      return {
        productId: idValue(q.productId),
        quantity: idValue(q.quantity),
        discount: discount(q.discount),
      };
    })
    .sort((a, b) => a.productId - b.productId);
  if (new Set(items.map((x) => x.productId)).size !== items.length)
    throw new BadRequestException("No repitas productos.");
  return items;
}
export function collections(v: unknown) {
  if (!Array.isArray(v) || v.length > 10)
    throw new BadRequestException("Ingresá hasta diez medios de cobro.");
  return v.map((raw) => {
    const q = objectBody(raw, ["amount", "method", "reference"]);
    if (typeof q.method !== "string" || !PAYMENT_METHODS.includes(q.method))
      throw new BadRequestException("Medio de pago inválido.");
    return {
      amount: monetary(q.amount),
      method: q.method,
      reference: optionalText(q.reference, "Referencia", 50),
    };
  });
}
export function retailInput(body: unknown) {
  const q = objectBody(body, [
    "clientId",
    "local",
    "tillId",
    "items",
    "payments",
    "note",
    "requestId",
  ]);
  return {
    clientId:
      q.clientId === undefined || q.clientId === null
        ? null
        : idValue(q.clientId),
    local: idValue(q.local),
    tillId: idValue(q.tillId),
    items: saleLines(q.items),
    payments: collections(q.payments),
    note: optionalText(q.note, "Observación", 200),
    requestId: uuid(q.requestId),
  };
}
export function returnInput(body: unknown) {
  const q = objectBody(body, [
    "kind",
    "saleId",
    "items",
    "reason",
    "refunds",
    "tillId",
    "requestId",
  ]);
  if (q.kind !== "wholesale" && q.kind !== "retail")
    throw new BadRequestException("Tipo de venta inválido.");
  if (!Array.isArray(q.items) || !q.items.length || q.items.length > 50)
    throw new BadRequestException("Elegí los productos a devolver.");
  const items = q.items
    .map((raw) => {
      const item = objectBody(raw, ["detailId", "quantity", "restock"]);
      if (typeof item.restock !== "boolean")
        throw new BadRequestException(
          "Indicá si la mercadería vuelve al stock.",
        );
      return {
        detailId: idValue(item.detailId),
        quantity: idValue(item.quantity),
        restock: item.restock,
      };
    })
    .sort((a, b) => a.detailId - b.detailId);
  if (new Set(items.map((x) => x.detailId)).size !== items.length)
    throw new BadRequestException("No repitas detalles.");
  return {
    kind: q.kind as "wholesale" | "retail",
    saleId: idValue(q.saleId),
    items,
    reason: text(q.reason, "Motivo", 200),
    refunds: collections(q.refunds ?? []),
    tillId:
      q.tillId === undefined || q.tillId === null ? null : idValue(q.tillId),
    requestId: uuid(q.requestId),
  };
}
export function assertTotal(values: { amount: string }[], total: string) {
  if (values.reduce((sum, p) => sum + cents(p.amount), 0n) !== cents(total))
    throw new ConflictException(
      `Los cobros o reintegros deben sumar exactamente ${total}.`,
    );
}

export function businessQuery(input: Record<string, unknown>) {
  const q = objectBody(input, [
    "search",
    "from",
    "to",
    "local",
    "user",
    "page",
    "pageSize",
    "state",
  ]);
  const base = auditQuery({
    search: q.search,
    from: q.from,
    to: q.to,
    page: q.page,
    pageSize: q.pageSize,
  });
  const state = q.state ?? "all";
  if (typeof state !== "string" || !["all", "open", "closed"].includes(state))
    throw new BadRequestException("Estado inválido.");
  return {
    ...base,
    local:
      q.local === undefined || q.local === "" ? undefined : idValue(q.local),
    user: q.user === undefined || q.user === "" ? undefined : idValue(q.user),
    state,
  };
}
export function businessWhere(
  q: ReturnType<typeof businessQuery>,
  alias: string,
  dateColumn = "Fecha",
) {
  const conditions: string[] = [],
    params: (string | number)[] = [];
  if (q.from !== undefined) {
    conditions.push(`${alias}.${dateColumn}>=?`);
    params.push(new Date(q.from).toISOString().slice(0, 23).replace("T", " "));
  }
  if (q.to !== undefined) {
    conditions.push(`${alias}.${dateColumn}<?`);
    params.push(new Date(q.to).toISOString().slice(0, 23).replace("T", " "));
  }
  if (q.local !== undefined) {
    conditions.push(`${alias}.Local=?`);
    params.push(q.local);
  }
  if (q.user !== undefined) {
    conditions.push(`${alias}.Id_Usuario=?`);
    params.push(q.user);
  }
  return { conditions, params };
}
