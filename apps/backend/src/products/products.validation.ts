// #==========# CAMPOS ORIGINALES Y PRECIOS EXACTOS #==========#
import { BadRequestException } from "@nestjs/common";
import { idValue, objectBody, text } from "../administration/validation.js";

export const PRODUCT_ROLES = [
  "administrador_sistema",
  "administrativo_general",
  "administrativo_ventas",
];

export function integer(value: unknown, label: string, zero = false): number {
  if (
    (typeof value !== "string" && typeof value !== "number") ||
    !/^\d+$/.test(String(value))
  )
    throw new BadRequestException(
      `${label}: usá un entero ${zero ? "no negativo" : "positivo"}.`,
    );
  const number = Number(value);
  if (
    !Number.isSafeInteger(number) ||
    number < (zero ? 0 : 1) ||
    number > 2147483647
  )
    throw new BadRequestException(`${label}: fuera del rango INT.`);
  return number;
}

// No convertir dinero a Number: admite los veinte enteros de DECIMAL(22,2).
export function money(value: unknown): string | null {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value !== "string" || !/^\d{1,20}(?:\.\d{1,2})?$/.test(value))
    throw new BadRequestException(
      "Precio: usá texto decimal no negativo, hasta veinte enteros y dos decimales.",
    );
  const [whole, fraction = ""] = value.split(".");
  return `${BigInt(whole)}.${fraction.padEnd(2, "0")}`;
}

export function productInput(body: unknown) {
  const value = objectBody(body, [
    "code",
    "name",
    "brandId",
    "retailPrice",
    "wholesalePrice",
    "purchasePrice",
  ]);
  return {
    code: text(value.code, "Código", 20),
    name: text(value.name, "Nombre", 100),
    brandId: idValue(value.brandId),
    retailPrice: money(value.retailPrice),
    wholesalePrice: money(value.wholesalePrice),
    purchasePrice: money(value.purchasePrice),
  };
}
export type ProductInput = ReturnType<typeof productInput>;

export function catalogQuery(input: Record<string, unknown>, stock = false) {
  const q = objectBody(
    input,
    stock
      ? ["search", "active", "local", "level", "page", "pageSize"]
      : ["search", "active", "brand", "brandId", "page", "pageSize"],
  );
  const search = queryText(q.search, 100),
    brand = queryText(q.brand, 50);
  const active = q.active ?? "true";
  if (typeof active !== "string" || !["true", "false", "all"].includes(active))
    throw new BadRequestException("Estado inválido.");
  const level = q.level ?? "all";
  if (typeof level !== "string" || !["all", "low", "out"].includes(level))
    throw new BadRequestException("Filtro de stock inválido.");
  const page = q.page === undefined ? 1 : idValue(q.page),
    pageSize = q.pageSize === undefined ? 10 : idValue(q.pageSize);
  if (page > 1000000 || pageSize > 50)
    throw new BadRequestException("Paginación fuera de rango.");
  return {
    search,
    brand,
    active,
    level,
    page,
    pageSize,
    brandId:
      q.brandId === undefined || q.brandId === ""
        ? undefined
        : idValue(q.brandId),
    local:
      q.local === undefined || q.local === "" ? undefined : idValue(q.local),
  };
}
export function queryText(value: unknown, maximum: number) {
  if (value === undefined || value === "") return "";
  if (typeof value !== "string" || value.trim().length > maximum)
    throw new BadRequestException("Filtro de texto inválido.");
  return value.trim();
}
export function movementInput(body: unknown) {
  const q = objectBody(body, [
    "productId",
    "local",
    "type",
    "quantity",
    "reason",
    "requestId",
  ]);
  if (q.type !== "ingreso" && q.type !== "egreso")
    throw new BadRequestException("Elegí ingreso o egreso.");
  if (
    typeof q.requestId !== "string" ||
    !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(
      q.requestId,
    )
  )
    throw new BadRequestException(
      "La operación requiere un identificador UUID v4.",
    );
  return {
    productId: idValue(q.productId),
    local: idValue(q.local),
    type: q.type as "ingreso" | "egreso",
    quantity: integer(q.quantity, "Cantidad"),
    reason: text(q.reason, "Motivo", 200),
    requestId: q.requestId.toLowerCase(),
  };
}
