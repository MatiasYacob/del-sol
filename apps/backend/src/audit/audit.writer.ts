// #==========# EVENTOS CONFIRMADOS, SIN SECRETOS #==========#
import type { PoolConnection } from "mysql2/promise";

export const AUDIT_ACTIONS = [
  "crear",
  "editar",
  "activar",
  "desactivar",
  "restablecer_password",
  "ingreso",
  "egreso",
  "saldo_inicial",
  "pagar",
  "anular",
  "cerrar",
  "devolucion",
] as const;
export type AuditAction = (typeof AUDIT_ACTIONS)[number];
export const AUDIT_MODULES = [
  "configuracion",
  "usuarios",
  "empleados",
  "productos",
  "marcas",
  "stock",
  "clientes",
  "zonas",
  "subzonas",
  "cuentas_clientes",
  "pagos_clientes",
  "ventas",
  "correcciones_clientes",
  "ventas_minoristas",
  "caja",
  "notas_credito",
] as const;
export type AuditModule = (typeof AUDIT_MODULES)[number];

// Lista explícita: nunca serializar bodies, hashes, cookies ni sesiones.
export function auditSnapshot(
  module: AuditModule,
  record?: Record<string, unknown>,
) {
  if (!record) return null;
  const fields: Record<AuditModule, string[]> = {
    configuracion: ["enabled", "version"],
    usuarios: ["username", "roleId", "employeeId", "active"],
    empleados: ["name", "surname", "document", "phone"],
    productos: [
      "code",
      "name",
      "brandId",
      "retailPrice",
      "wholesalePrice",
      "purchasePrice",
      "active",
    ],
    marcas: ["description"],
    clientes: ["name", "cuit", "address", "phone", "email", "zoneId", "active"],
    zonas: ["description"],
    subzonas: ["description", "zoneId"],
    cuentas_clientes: [
      "clientId",
      "clientName",
      "accountId",
      "balance",
      "amount",
      "paymentId",
      "tillId",
      "method",
      "reference",
      "note",
      "reason",
      "requestId",
      "operation",
    ],
    pagos_clientes: [
      "clientId",
      "clientName",
      "accountId",
      "balance",
      "amount",
      "paymentId",
      "tillId",
      "method",
      "reference",
      "note",
      "reason",
      "requestId",
      "operation",
    ],
    ventas: [
      "stockControlled",
      "clientId",
      "clientName",
      "accountId",
      "balance",
      "amount",
      "reference",
      "operation",
      "requestId",
      "local",
      "items",
      "date",
      "note",
    ],
    correcciones_clientes: [
      "clientId",
      "clientName",
      "accountId",
      "balance",
      "amount",
      "originalEventId",
      "version",
      "cancelled",
      "reason",
      "requestId",
      "operation",
      "movement",
      "input",
    ],
    ventas_minoristas: [
      "stockControlled",
      "remittanceNumber",
      "local",
      "clientId",
      "amount",
      "discount",
      "items",
      "payments",
      "requestId",
      "operation",
    ],
    caja: [
      "local",
      "fund",
      "note",
      "requestId",
      "operation",
      "methods",
      "expectedCash",
      "declared",
      "difference",
    ],
    notas_credito: [
      "kind",
      "saleId",
      "clientId",
      "accountId",
      "amount",
      "applied",
      "refund",
      "balance",
      "reason",
      "reference",
      "requestId",
      "items",
      "operation",
    ],
    stock: [
      "productId",
      "code",
      "name",
      "local",
      "stock",
      "minimum",
      "quantity",
      "reason",
      "requestId",
    ],
  };
  return Object.fromEntries(
    fields[module].map((key) => [key, record[key] ?? null]),
  );
}

export async function writeAudit(
  connection: PoolConnection,
  actorId: string,
  module: AuditModule,
  action: AuditAction,
  recordId: number,
  before?: Record<string, unknown>,
  after?: Record<string, unknown>,
) {
  const previous = auditSnapshot(module, before);
  const next = auditSnapshot(module, after);
  if (action === "editar" && JSON.stringify(previous) === JSON.stringify(next))
    return;
  await connection.execute(
    `INSERT INTO auditoria_eventos
      (fecha_ms,actor_id,actor_nombre,modulo,accion,registro_id,detalle)
      SELECT ?,Id,Nombre,?,?,?,? FROM Usuario WHERE Id=?`,
    [
      Date.now(),
      module,
      action,
      recordId,
      JSON.stringify({ before: previous, after: next }),
      actorId,
    ],
  );
}
