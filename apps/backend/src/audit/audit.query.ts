// #==========# FILTROS ACOTADOS Y FECHAS DE ARGENTINA #==========#
import { BadRequestException } from "@nestjs/common";
import { idValue, objectBody } from "../administration/validation.js";
import { AUDIT_ACTIONS, AUDIT_MODULES } from "./audit.writer.js";

function dateBoundary(value: unknown, nextDay = false) {
  if (value === undefined || value === "") return undefined;
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value))
    throw new BadRequestException("Usá fechas con formato AAAA-MM-DD.");
  const date = new Date(value + "T00:00:00Z");
  if (
    !Number.isFinite(date.getTime()) ||
    date.toISOString().slice(0, 10) !== value ||
    Number(value.slice(0, 4)) < 2000 ||
    Number(value.slice(0, 4)) > 2100
  )
    throw new BadRequestException("La fecha no es válida (2000 a 2100).");
  // Medianoche UTC-03:00. Hasta incluye el día completo y excluye el siguiente.
  return date.getTime() + 3 * 60 * 60 * 1000 + (nextDay ? 86400000 : 0);
}

export function auditQuery(input: Record<string, unknown>) {
  const query = objectBody(input, [
    "search",
    "user",
    "actorId",
    "module",
    "action",
    "from",
    "to",
    "page",
    "pageSize",
  ]);
  const string = (key: string, maximum: number) => {
    const value = query[key] ?? "";
    if (typeof value !== "string" || value.trim().length > maximum)
      throw new BadRequestException(`Filtro ${key} inválido.`);
    return value.trim();
  };
  const search = string("search", 100),
    user = string("user", 50);
  const module = string("module", 30),
    action = string("action", 40);
  if (module && !(AUDIT_MODULES as readonly string[]).includes(module))
    throw new BadRequestException("Módulo de auditoría inválido.");
  if (action && !(AUDIT_ACTIONS as readonly string[]).includes(action))
    throw new BadRequestException("Actividad de auditoría inválida.");
  const from = dateBoundary(query.from),
    to = dateBoundary(query.to, true);
  if (from !== undefined && to !== undefined && from >= to)
    throw new BadRequestException(
      "La fecha desde no puede superar la fecha hasta.",
    );
  const page = query.page === undefined ? 1 : idValue(query.page);
  const pageSize = query.pageSize === undefined ? 10 : idValue(query.pageSize);
  if (page > 1000000 || pageSize > 50)
    throw new BadRequestException("Paginación fuera de rango.");
  const actorId =
    query.actorId === undefined ? undefined : idValue(query.actorId);
  return { search, user, actorId, module, action, from, to, page, pageSize };
}
