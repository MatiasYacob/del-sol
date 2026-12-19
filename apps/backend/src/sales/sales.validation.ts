// #==========# IMPORTES CALCULADOS EN EL SERVIDOR #==========#
import { discount, collections } from "./commerce.validation.js";
import { BadRequestException } from "@nestjs/common";
import { objectBody, idValue, text } from "../administration/validation.js";

export function saleInput(body: unknown) {
  const q = objectBody(body, [
    "clientId",
    "local",
    "items",
    "note",
    "requestId",
    "payments",
    "tillId",
  ]);
  if (
    typeof q.requestId !== "string" ||
    !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(
      q.requestId,
    )
  )
    throw new BadRequestException("Se requiere un UUID v4 por venta.");
  if (!Array.isArray(q.items) || !q.items.length || q.items.length > 50)
    throw new BadRequestException("La venta requiere entre 1 y 50 productos.");
  const items = q.items
    .map((item) => {
      const line = objectBody(item, ["productId", "quantity", "discount"]);
      const quantity = idValue(line.quantity);
      if (quantity > 2147483647)
        throw new BadRequestException("Cantidad fuera de rango.");
      return {
        productId: idValue(line.productId),
        quantity,
        discount: discount(line.discount),
      };
    })
    .sort((a, b) => a.productId - b.productId);
  if (new Set(items.map((item) => item.productId)).size !== items.length)
    throw new BadRequestException("Cada producto debe figurar una sola vez.");
  return {
    payments: collections(q.payments ?? []),
    tillId: q.tillId === undefined ? undefined : idValue(q.tillId),
    clientId: idValue(q.clientId),
    local: idValue(q.local),
    items,
    note:
      q.note === undefined || q.note === ""
        ? ""
        : text(q.note, "Observación", 75),
    requestId: q.requestId.toLowerCase(),
  };
}
export type SaleInput = ReturnType<typeof saleInput>;
