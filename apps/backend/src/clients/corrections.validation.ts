// #==========# MOTIVO OBLIGATORIO Y CONTROL DE VERSIÓN #==========#
import { BadRequestException, ConflictException } from "@nestjs/common";
import { objectBody, idValue, text } from "../administration/validation.js";
import { money } from "../products/products.validation.js";
import { cents, PAYMENT_METHODS } from "./clients.validation.js";

export function correctionInput(body: unknown) {
  const q = objectBody(body, [
    "mode",
    "expectedVersion",
    "reason",
    "requestId",
    "amount",
    "method",
    "reference",
    "note",
    "items",
    "tillId",
  ]);
  if (typeof q.mode !== "string" || !["modify", "cancel"].includes(q.mode))
    throw new BadRequestException("Tipo de corrección inválido.");
  if (
    !Number.isInteger(q.expectedVersion) ||
    Number(q.expectedVersion) < 0 ||
    Number(q.expectedVersion) > 2147483646
  )
    throw new BadRequestException("Versión inválida. Actualizá el historial.");
  if (
    typeof q.requestId !== "string" ||
    !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(
      q.requestId,
    )
  )
    throw new BadRequestException("Se requiere un UUID v4 por corrección.");
  const optional = (value: unknown, label: string, max: number) =>
    value === undefined
      ? undefined
      : value === ""
        ? ""
        : text(value, label, max);
  const amount = q.amount === undefined ? undefined : money(q.amount);
  if (amount !== undefined && (!amount || cents(amount) <= 0n))
    throw new BadRequestException("El importe debe ser positivo.");
  if (
    q.method !== undefined &&
    (typeof q.method !== "string" || !PAYMENT_METHODS.includes(q.method))
  )
    throw new BadRequestException("Medio de pago inválido.");
  let items: { productId: number; quantity: number }[] | undefined;
  if (q.items !== undefined) {
    if (!Array.isArray(q.items) || !q.items.length || q.items.length > 50)
      throw new BadRequestException("Detalle de remito inválido.");
    items = q.items
      .map((item) => {
        const line = objectBody(item, ["productId", "quantity"]);
        const quantity = idValue(line.quantity);
        if (quantity > 2147483647)
          throw new BadRequestException("Cantidad fuera de rango.");
        return { productId: idValue(line.productId), quantity };
      })
      .sort((a, b) => a.productId - b.productId);
    if (new Set(items.map((item) => item.productId)).size !== items.length)
      throw new BadRequestException("No se admiten productos repetidos.");
  }
  if (
    q.mode === "cancel" &&
    ["amount", "method", "reference", "note", "items"].some(
      (key) => q[key] !== undefined,
    )
  )
    throw new BadRequestException(
      "La anulación solo requiere motivo, versión e identificador.",
    );
  return {
    mode: q.mode as "modify" | "cancel",
    expectedVersion: Number(q.expectedVersion),
    ...(q.tillId === undefined ? {} : { tillId: idValue(q.tillId) }),
    reason: text(q.reason, "Motivo de la corrección", 200),
    requestId: q.requestId.toLowerCase(),
    ...(amount === undefined ? {} : { amount: amount! }),
    ...(q.method === undefined ? {} : { method: q.method as string }),
    ...(q.reference === undefined
      ? {}
      : { reference: optional(q.reference, "Referencia", 50) }),
    ...(q.note === undefined
      ? {}
      : { note: optional(q.note, "Observación", 200) }),
    ...(items === undefined ? {} : { items }),
  };
}
export type CorrectionInput = ReturnType<typeof correctionInput>;

// Una corrección no puede convertir un pago histórico en un adelanto inexistente.
export function validateLedger(
  rows: {
    id: number;
    dateMs: number;
    amount: string;
    payment: boolean;
    cancelled: boolean;
  }[],
  expectedBalance: string,
) {
  let balance = 0n;
  for (const row of [...rows].sort(
    (a, b) => a.dateMs - b.dateMs || a.id - b.id,
  )) {
    if (row.cancelled) continue;
    balance += cents(row.amount) * (row.payment ? -1n : 1n);
    if (balance < 0n)
      throw new ConflictException(
        "La corrección dejaría un pago sin deuda suficiente en su fecha. Corregí o anulá primero ese pago.",
      );
  }
  if (balance !== cents(expectedBalance))
    throw new ConflictException(
      "El saldo no coincide con el historial completo. Se debe revisar la cuenta antes de corregir.",
    );
}
