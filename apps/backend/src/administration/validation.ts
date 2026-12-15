// #==========# VALIDACIÓN DE ENTRADAS SIN CAMBIAR EL MODELO #==========#
import { BadRequestException } from "@nestjs/common";

export interface EmployeeInput {
  name: string;
  surname: string;
  document: number | null;
  phone: string | null;
}
export interface UserInput {
  username: string;
  roleId: number;
  employeeId: number | null;
}
export interface CreateUserInput extends UserInput {
  password: string;
  employee?: EmployeeInput;
}

export function objectBody(
  body: unknown,
  allowed: string[],
): Record<string, unknown> {
  if (!body || typeof body !== "object" || Array.isArray(body))
    throw new BadRequestException("El cuerpo debe ser un objeto.");
  const value = body as Record<string, unknown>;
  if (Object.keys(value).some((key) => !allowed.includes(key)))
    throw new BadRequestException("Hay campos no admitidos.");
  return value;
}

export function text(value: unknown, label: string, maximum = 50): string {
  if (
    typeof value !== "string" ||
    !value.trim() ||
    value.trim().length > maximum
  ) {
    throw new BadRequestException(
      `${label}: ingresá entre 1 y ${maximum} caracteres.`,
    );
  }
  return value.trim();
}

export function idValue(value: unknown): number {
  if (
    (typeof value !== "string" && typeof value !== "number") ||
    !/^\d+$/.test(String(value))
  )
    throw new BadRequestException(
      "El identificador debe ser un entero positivo.",
    );
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id < 1 || id > 2147483647)
    throw new BadRequestException(
      "Identificador fuera del rango INT del modelo.",
    );
  return id;
}

export function employeeInput(body: unknown): EmployeeInput {
  const value = objectBody(body, ["name", "surname", "document", "phone"]);
  const document =
    value.document === null ||
    value.document === undefined ||
    value.document === ""
      ? null
      : idValue(value.document);
  const phone =
    value.phone === null || value.phone === undefined || value.phone === ""
      ? null
      : text(value.phone, "Teléfono");
  return {
    name: text(value.name, "Nombre"),
    surname: text(value.surname, "Apellido"),
    document,
    phone,
  };
}

export function passwordInput(body: unknown): string {
  const value = objectBody(body, ["password", "confirmation"]);
  if (
    typeof value.password !== "string" ||
    value.password.length < 12 ||
    value.password.length > 256
  )
    throw new BadRequestException(
      "La contraseña debe tener entre 12 y 256 caracteres.",
    );
  if (value.confirmation !== value.password)
    throw new BadRequestException("Las contraseñas no coinciden.");
  return value.password;
}

export function userInput(body: unknown): UserInput {
  const value = objectBody(body, ["username", "roleId", "employeeId"]);
  return {
    username: text(value.username, "Usuario"),
    roleId: idValue(value.roleId),
    employeeId: value.employeeId === null ? null : idValue(value.employeeId),
  };
}

export function createUserInput(body: unknown): CreateUserInput {
  const value = objectBody(body, [
    "username",
    "roleId",
    "employeeId",
    "employee",
    "password",
    "confirmation",
  ]);
  if (
    value.employee !== undefined &&
    value.employeeId !== null &&
    value.employeeId !== undefined
  )
    throw new BadRequestException(
      "Elegí un empleado existente o creá uno nuevo, no ambos.",
    );
  if (
    value.employee === undefined &&
    (value.employeeId === null || value.employeeId === undefined)
  )
    throw new BadRequestException("El alta requiere un empleado.");
  const base = userInput({
    username: value.username,
    roleId: value.roleId,
    employeeId: value.employeeId ?? null,
  });
  return {
    ...base,
    password: passwordInput({
      password: value.password,
      confirmation: value.confirmation,
    }),
    ...(value.employee !== undefined
      ? { employee: employeeInput(value.employee) }
      : {}),
  };
}

export function listQuery(query: Record<string, unknown>) {
  if (query.search !== undefined && typeof query.search !== "string")
    throw new BadRequestException("La búsqueda debe ser texto.");
  const search = (query.search as string | undefined)?.trim() ?? "";
  if (search.length > 100)
    throw new BadRequestException("La búsqueda admite hasta 100 caracteres.");
  const page = query.page === undefined ? 1 : idValue(query.page);
  const pageSize = query.pageSize === undefined ? 10 : idValue(query.pageSize);
  if (pageSize > 50 || page > 1000000)
    throw new BadRequestException("Paginación fuera de rango.");
  const active = query.active ?? "all";
  if (
    !["all", "true", "false"].includes(String(active)) ||
    typeof active !== "string"
  )
    throw new BadRequestException("Filtro de estado inválido.");
  return { search, page, pageSize, active };
}
