// #==========# CAMPOS ORIGINALES, FECHAS DE NEGOCIO Y CENTAVOS EXACTOS #==========#
import { BadRequestException } from "@nestjs/common";
import { idValue, objectBody, text } from "../administration/validation.js";
import { cuitValue } from "../clients/clients.validation.js";
import { money } from "../products/products.validation.js";
export const SUPPLIER_ROLES = [
  "administrador_sistema",
  "administrativo_general",
];
export const SUPPLIER_METHODS = {
  efectivo: 1,
  transferencia: 2,
  tarjeta: 3,
  cheque: 4,
  otro: 5,
} as const;
export const MAX_MONEY = 9999999999999999999999n;
export function supplierCents(value: string) {
  const negative = value.startsWith("-");
  const [a, b = ""] = (negative ? value.slice(1) : value).split(".");
  const result = BigInt(a) * 100n + BigInt(b.padEnd(2, "0"));
  return negative ? -result : result;
}
export function supplierAmount(value: bigint) {
  const absolute = value < 0n ? -value : value;
  return `${value < 0n ? "-" : ""}${absolute / 100n}.${String(absolute % 100n).padStart(2, "0")}`;
}
export const supplierToday = () =>
  new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 10);
export function supplierDate(
  value: unknown,
  label = "Fecha",
  allowFuture = false,
) {
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
    value < "1000-01-01" ||
    !Number.isFinite(Date.parse(value + "T00:00:00Z")) ||
    new Date(value + "T00:00:00Z").toISOString().slice(0, 10) !== value ||
    (!allowFuture && value > supplierToday())
  )
    throw new BadRequestException(
      `${label}: indicá una fecha válida${allowFuture ? "" : " no posterior a hoy"}.`,
    );
  return value;
}
export function supplierInput(body: unknown) {
  const q = objectBody(body, [
    "name",
    "cuit",
    "address",
    "phone",
    "email",
    "contact",
  ]);
  const optional = (value: unknown, label: string) =>
    value === null || value === undefined || value === ""
      ? null
      : text(value, label, 50);
  const email = optional(q.email, "Correo");
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    throw new BadRequestException("Ingresá un correo válido.");
  return {
    name: text(q.name, "Razón social", 50),
    cuit: cuitValue(q.cuit),
    address: text(q.address, "Dirección", 50),
    phone: optional(q.phone, "Teléfono"),
    email,
    contact: optional(q.contact, "Contacto"),
  };
}
export type SupplierInput = ReturnType<typeof supplierInput>;
export type SupplierOperation = "invoice" | "payment" | "credit";
export function supplierFinancial(body: unknown, kind: SupplierOperation) {
  const q = objectBody(
    body,
    kind === "invoice"
      ? ["number", "amount", "date", "dueDate", "requestId"]
      : kind === "payment"
        ? ["receipt", "amount", "date", "method", "requestId"]
        : ["number", "amount", "date", "invoiceId", "reason", "requestId"],
  );
  const amount = money(q.amount);
  if (!amount || supplierCents(amount) <= 0n)
    throw new BadRequestException(
      "El importe debe ser un decimal positivo enviado como texto.",
    );
  if (
    typeof q.requestId !== "string" ||
    !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(
      q.requestId,
    )
  )
    throw new BadRequestException(
      "Se requiere un UUID v4 para evitar duplicados.",
    );
  const date = supplierDate(q.date);
  let number: string | null = null,
    receipt: number | null = null,
    dueDate: string | null = null,
    invoiceId: number | null = null,
    method: keyof typeof SUPPLIER_METHODS | null = null,
    reason: string | null = null;
  if (kind === "invoice") {
    number = text(q.number, "Número de factura", 13);
    dueDate = supplierDate(q.dueDate, "Vencimiento", true);
    if (dueDate < date)
      throw new BadRequestException(
        "El vencimiento no puede ser anterior a la emisión.",
      );
  }
  if (kind === "payment") {
    receipt = idValue(q.receipt);
    if (
      typeof q.method !== "string" ||
      !Object.hasOwn(SUPPLIER_METHODS, q.method)
    )
      throw new BadRequestException("Medio de pago inválido.");
    method = q.method as keyof typeof SUPPLIER_METHODS;
  }
  if (kind === "credit") {
    number = text(q.number, "Número de nota", 13);
    invoiceId =
      q.invoiceId === undefined || q.invoiceId === null || q.invoiceId === ""
        ? null
        : idValue(q.invoiceId);
    reason = text(q.reason, "Motivo", 250);
  }
  return {
    kind,
    amount,
    date,
    number,
    receipt,
    dueDate,
    invoiceId,
    method,
    reason,
    requestId: q.requestId.toLowerCase(),
  };
}
export type SupplierFinancial = ReturnType<typeof supplierFinancial>;
export function supplierQuery(body: Record<string, unknown>, history = false) {
  const q = objectBody(
    body,
    history
      ? ["search", "kind", "from", "to", "page", "pageSize"]
      : ["search", "active", "debt", "page", "pageSize"],
  );
  const search =
    q.search === undefined || q.search === ""
      ? ""
      : text(q.search, "Búsqueda", 100);
  const active = q.active ?? "true",
    debt = q.debt ?? "all",
    kind = q.kind ?? "all";
  if (
    typeof active !== "string" ||
    !["true", "false", "all"].includes(active) ||
    typeof debt !== "string" ||
    !["all", "pending", "clear", "credit", "overdue"].includes(debt) ||
    typeof kind !== "string" ||
    !["all", "invoice", "payment", "credit"].includes(kind)
  )
    throw new BadRequestException("Filtro inválido.");
  const page = q.page === undefined ? 1 : idValue(q.page),
    pageSize = q.pageSize === undefined ? 10 : idValue(q.pageSize);
  if (page > 1000000 || pageSize > 50)
    throw new BadRequestException("Paginación fuera de rango.");
  const from =
      q.from === undefined || q.from === ""
        ? undefined
        : supplierDate(q.from, "Desde", true),
    to =
      q.to === undefined || q.to === ""
        ? undefined
        : supplierDate(q.to, "Hasta", true);
  if (from && to && from > to)
    throw new BadRequestException("Desde no puede ser posterior a Hasta.");
  return {
    search,
    active: String(active),
    debt: String(debt),
    kind: String(kind),
    page,
    pageSize,
    from,
    to,
  };
}
