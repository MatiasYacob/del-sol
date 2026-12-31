// #==========# SOLICITUD ESTRICTA Y NORMALIZADA PARA REINTENTOS SEGUROS #==========#
import { BadRequestException } from "@nestjs/common";
import { objectBody, idValue, text } from "../administration/validation.js";
import {
  collections,
  optionalText,
  saleLines,
  uuid,
} from "./commerce.validation.js";
export function retailCorrectionInput(body: unknown) {
  const q = objectBody(body, [
    "version",
    "cancel",
    "reason",
    "clientId",
    "items",
    "payments",
    "note",
    "tillId",
    "requestId",
    "previewToken",
  ]);
  if (
    q.previewToken !== undefined &&
    (typeof q.previewToken !== "string" ||
      !/^[a-f0-9]{64}$/.test(q.previewToken))
  )
    throw new BadRequestException("La vista previa no es válida.");
  if (
    !Number.isInteger(q.version) ||
    Number(q.version) < 0 ||
    Number(q.version) >= 2147483647
  )
    throw new BadRequestException("Versión inválida. Volvé a abrir la venta.");
  if (typeof q.cancel !== "boolean")
    throw new BadRequestException("Indicá si se anula la venta.");
  const cancel = q.cancel;
  // Una anulación no admite datos que parezcan modificar el comprobante.
  if (
    cancel &&
    (q.items !== undefined ||
      q.payments !== undefined ||
      q.clientId !== undefined ||
      q.note !== undefined)
  )
    throw new BadRequestException(
      "La anulación solo admite versión, motivo y caja.",
    );
  return {
    version: Number(q.version),
    cancel,
    reason: text(q.reason, "Motivo", 200),
    clientId:
      cancel || q.clientId === null || q.clientId === undefined
        ? null
        : idValue(q.clientId),
    items: cancel ? [] : saleLines(q.items),
    payments: cancel ? [] : collections(q.payments),
    note: cancel ? "" : optionalText(q.note, "Observación", 200),
    tillId:
      q.tillId === null || q.tillId === undefined ? null : idValue(q.tillId),
    requestId: uuid(q.requestId),
    previewToken: q.previewToken as string | undefined,
  };
}
export type RetailCorrectionInput = ReturnType<typeof retailCorrectionInput>;
// MySQL puede reordenar las claves JSON: la igualdad no depende del orden físico.
export const canonicalRetailJson = (value: unknown): string =>
  JSON.stringify(value, (_key, item) =>
    item && typeof item === "object" && !Array.isArray(item)
      ? Object.fromEntries(
          Object.keys(item)
            .sort()
            .map((key) => [key, item[key]]),
        )
      : item,
  );
