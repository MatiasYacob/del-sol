// #==========# MODELO ORIGINAL Y DINERO EXACTO #==========#
import { BadRequestException } from "@nestjs/common";
import { objectBody, idValue, text } from "../administration/validation.js";
import { money } from "../products/products.validation.js";
export const CLIENT_ROLES = [
  "administrador_sistema",
  "administrativo_general",
  "administrativo_ventas",
];
export const BALANCE_ROLES = [
  "administrador_sistema",
  "administrativo_general",
];
export const PAYMENT_METHODS = [
  "efectivo",
  "transferencia",
  "tarjeta",
  "cheque",
  "otro",
];
export function cuitValue(value: unknown): string | null {
  if (value === undefined || value === null || value === "") return null;
  if (
    typeof value !== "string" ||
    !/^\d{1,19}$/.test(value) ||
    BigInt(value) < 1n ||
    BigInt(value) > 9223372036854775807n
  )
    throw new BadRequestException(
      "CUIT: usá texto numérico positivo dentro de BIGINT; no se admite notación exponencial.",
    );
  return BigInt(value).toString();
}
export function clientInput(body: unknown) {
  const q = objectBody(body, [
    "name",
    "cuit",
    "address",
    "phone",
    "email",
    "zoneId",
  ]);
  const email = text(q.email, "Correo", 50);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    throw new BadRequestException("Ingresá un correo válido.");
  return {
    name: text(q.name, "Nombre", 50),
    cuit: cuitValue(q.cuit),
    address: text(q.address, "Dirección", 50),
    phone: text(q.phone, "Teléfono", 50),
    email,
    zoneId: idValue(q.zoneId),
  };
}
export type ClientInput = ReturnType<typeof clientInput>;
export function clientQuery(input: Record<string, unknown>, catalog = false) {
  const q = objectBody(
    input,
    catalog
      ? ["search", "page", "pageSize", "zoneId"]
      : ["search", "active", "zone", "zoneId", "debt", "page", "pageSize"],
  );
  const string = (value: unknown, maximum: number) => {
    if (value === undefined || value === "") return "";
    if (typeof value !== "string" || value.trim().length > maximum)
      throw new BadRequestException("Filtro de texto inválido.");
    return value.trim();
  };
  const active = q.active ?? "true",
    debt = q.debt ?? "all";
  if (typeof active !== "string" || !["all", "true", "false"].includes(active))
    throw new BadRequestException("Estado inválido.");
  if (
    typeof debt !== "string" ||
    !["all", "pending", "clear", "overdue"].includes(debt)
  )
    throw new BadRequestException("Filtro de deuda inválido.");
  const page = q.page === undefined ? 1 : idValue(q.page),
    pageSize = q.pageSize === undefined ? 10 : idValue(q.pageSize);
  if (page > 1000000 || pageSize > 50)
    throw new BadRequestException("Paginación fuera de rango.");
  return {
    search: string(q.search, catalog ? 50 : 100),
    zone: string(q.zone, 50),
    active,
    debt,
    page,
    pageSize,
    zoneId:
      q.zoneId === undefined || q.zoneId === "" ? undefined : idValue(q.zoneId),
  };
}
export const cents = (value: string) => {
  const [whole, fraction = ""] = value.split(".");
  return BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"));
};
export const amountString = (value: bigint) =>
  `${value / 100n}.${String(value % 100n).padStart(2, "0")}`;
export function financialInput(body: unknown, payment = false) {
  const q = objectBody(
    body,
    payment
      ? ["amount", "method", "reference", "note", "requestId", "tillId"]
      : ["amount", "reason", "requestId"],
  );
  const amount = money(q.amount);
  if (!amount || cents(amount) <= 0n)
    throw new BadRequestException(
      "El importe debe ser mayor que cero y enviarse como texto decimal.",
    );
  if (
    typeof q.requestId !== "string" ||
    !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(
      q.requestId,
    )
  )
    throw new BadRequestException(
      "Se requiere un identificador UUID v4 por operación.",
    );
  if (
    payment &&
    (typeof q.method !== "string" || !PAYMENT_METHODS.includes(q.method))
  )
    throw new BadRequestException("Medio de pago inválido.");
  const optional = (value: unknown, label: string, max: number) =>
    value === undefined || value === "" ? "" : text(value, label, max);
  return {
    amount,
    tillId: q.tillId === undefined ? undefined : idValue(q.tillId),
    requestId: q.requestId.toLowerCase(),
    reason: payment ? "" : text(q.reason, "Motivo", 200),
    method: payment ? (q.method as string) : "",
    reference: optional(q.reference, "Referencia", 50),
    note: optional(q.note, "Observación", 200),
  };
}
export type FinancialInput = ReturnType<typeof financialInput>;
