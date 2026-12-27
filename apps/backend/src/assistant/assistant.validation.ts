// #==========# ACCIONES CERRADAS; NUNCA INTERPRETAR SQL NI INSTRUCCIONES LIBRES #==========#
import { BadRequestException } from "@nestjs/common";
import { idValue, objectBody, text } from "../administration/validation.js";
import { uuid } from "../sales/commerce.validation.js";
export const ASSISTANT_ROLES = [
  "administrador_sistema",
  "administrativo_general",
  "administrativo_ventas",
];
export const ASSISTANT_ACTIONS = [
  "products",
  "clients",
  "price",
  "stock",
  "information",
  "account",
  "search",
  "select",
  "page",
  "back",
  "menu",
  "again",
  "exit",
] as const;
export type AssistantAction = (typeof ASSISTANT_ACTIONS)[number];
export function conversationId(value: string) {
  return uuid(value);
}
export function createConversation(body: unknown) {
  const b = objectBody(body, ["requestId"]);
  return { requestId: uuid(b.requestId) };
}
export function assistantCommand(body: unknown) {
  const b = objectBody(body, [
    "action",
    "version",
    "requestId",
    "value",
    "searchBy",
    "id",
    "page",
  ]);
  if (
    typeof b.action !== "string" ||
    !(ASSISTANT_ACTIONS as readonly string[]).includes(b.action)
  )
    throw new BadRequestException("Elegí una opción disponible del asistente.");
  if (!Number.isSafeInteger(b.version) || Number(b.version) < 0)
    throw new BadRequestException("Versión de conversación inválida.");
  const action = b.action as AssistantAction;
  const allowed = [
    "action",
    "version",
    "requestId",
    ...(action === "search"
      ? ["value", "searchBy"]
      : action === "select"
        ? ["id", "value", "searchBy"]
        : action === "page"
          ? ["page"]
          : []),
  ];
  objectBody(body, allowed);
  const searchBy = b.searchBy;
  if (searchBy !== undefined && !["cuit", "name"].includes(String(searchBy)))
    throw new BadRequestException("Elegí CUIT o nombre.");
  const page = action === "page" ? idValue(b.page) : undefined;
  if (page && page > 1000000)
    throw new BadRequestException("Página fuera de rango.");
  if (
    action === "select" &&
    b.value !== undefined &&
    (typeof b.value !== "string" || b.value.trim().length > 100)
  )
    throw new BadRequestException("Búsqueda inválida.");
  return {
    action,
    version: Number(b.version),
    requestId: uuid(b.requestId),
    value:
      action === "search"
        ? text(b.value, "Búsqueda", 100)
        : action === "select" && typeof b.value === "string"
          ? b.value.trim()
          : undefined,
    searchBy: searchBy as "cuit" | "name" | undefined,
    id: action === "select" ? idValue(b.id) : undefined,
    page,
  };
}
export type AssistantCommand = ReturnType<typeof assistantCommand>;
export function normalizeCuit(value: string) {
  if (!/^[\d\s-]+$/.test(value))
    throw new BadRequestException(
      "CUIT: ingresá solo números, espacios o guiones.",
    );
  const digits = value.replace(/[\s-]/g, "");
  if (!/^\d{1,19}$/.test(digits))
    throw new BadRequestException(
      "CUIT: ingresá entre 1 y 19 dígitos, como admite el modelo.",
    );
  return BigInt(digits).toString();
}
export function detailQuery(raw: Record<string, unknown>) {
  const q = objectBody(raw, ["version", "page"]);
  if (
    typeof q.version !== "string" ||
    !/^\d+$/.test(q.version) ||
    !Number.isSafeInteger(Number(q.version))
  )
    throw new BadRequestException("Versión de detalle inválida.");
  const page = idValue(q.page ?? 1);
  if (page > 1000000) throw new BadRequestException("Página fuera de rango.");
  return { version: Number(q.version), page };
}

// #==========# COINCIDENCIAS LIMITADAS PARA EL DESPLEGABLE #==========#
export function suggestionQuery(raw: Record<string, unknown>) {
  const q = objectBody(raw, ["version", "value", "searchBy"]);
  const { version } = detailQuery({ version: q.version });
  if (typeof q.value !== "string" || q.value.trim().length > 100)
    throw new BadRequestException("Búsqueda inválida.");
  if (
    q.searchBy !== undefined &&
    q.searchBy !== "cuit" &&
    q.searchBy !== "name"
  )
    throw new BadRequestException("Elegí CUIT o nombre.");
  return {
    version,
    value: q.value.trim(),
    searchBy: q.searchBy as "cuit" | "name" | undefined,
  };
}
