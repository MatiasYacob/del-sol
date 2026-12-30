// #==========# COMPROBANTE COMPLETO EN UNA LECTURA CONSISTENTE; SIN CERRAR LA CAJA #==========#
import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type { RowDataPacket } from "mysql2/promise";
import { DatabaseService } from "../database/database.service.js";
import { idValue, objectBody } from "../administration/validation.js";
import { ROLE_CODES } from "../auth/roles.js";
import {
  BALANCE_ROLES,
  CLIENT_ROLES,
  cents,
} from "../clients/clients.validation.js";
import { cashSummary, signed } from "./cash.core.js";

export type CashMethod = {
  method: string;
  income: string;
  expense: string;
  net: string;
};
export function cashDocumentSummary(summary: {
  expectedCash: string;
  methods: CashMethod[];
}) {
  const methods = summary.methods
    .map((m) => ({
      method: String(m.method),
      income: String(m.income),
      expense: String(m.expense),
      net: String(m.net),
    }))
    .sort((a, b) => a.method.localeCompare(b.method));
  const income = methods.reduce((n, m) => n + cents(m.income), 0n),
    expense = methods.reduce((n, m) => n + cents(m.expense), 0n);
  return {
    expectedCash: String(summary.expectedCash),
    methods,
    income: signed(income),
    expense: signed(expense),
    net: signed(income - expense),
  };
}

@Injectable()
export class CashDocumentsService {
  constructor(private readonly db: DatabaseService) {}
  async document(
    actor: string,
    key: string,
    query: Record<string, unknown> = {},
  ) {
    const id = idValue(key);
    objectBody(query, []);
    const c = await this.db.pool.getConnection();
    try {
      await c.query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ");
      await c.query("START TRANSACTION WITH CONSISTENT SNAPSHOT, READ ONLY");
      const asOf = new Date().toISOString();
      const [actors] = await c.execute<RowDataPacket[]>(
        "SELECT s.activo,r.`Descripción` AS role FROM Usuario u JOIN usuario_seguridad s ON s.usuario_id=u.Id JOIN Rol r ON r.Id=u.Id_Rol WHERE u.Id=?",
        [actor],
      );
      const role = ROLE_CODES[actors[0]?.role];
      if (!actors[0]?.activo || !CLIENT_ROLES.includes(role))
        throw new ForbiddenException("Tu cuenta ya no puede consultar cajas.");
      const [rows] = await c.execute<RowDataPacket[]>(
        "SELECT t.*,u.Nombre AS username,e.Nombre AS firstName,e.Apellido AS lastName FROM Caja_Turno t JOIN Usuario u ON u.Id=t.Id_Usuario LEFT JOIN Empleado e ON e.Id=u.Id_empleado WHERE t.Id=?",
        [id],
      );
      const row = rows[0];
      if (!row) throw new NotFoundException("Caja no encontrada.");
      if (String(row.Id_Usuario) !== actor && !BALANCE_ROLES.includes(role))
        throw new ForbiddenException("No podés consultar esa caja.");
      const closed = row.Fecha_Cierre !== null;
      const stored = row.Resumen_Cierre
        ? typeof row.Resumen_Cierre === "string"
          ? JSON.parse(row.Resumen_Cierre)
          : row.Resumen_Cierre
        : null;
      if (
        closed &&
        (!stored ||
          !Array.isArray(stored.methods) ||
          typeof stored.expectedCash !== "string")
      )
        throw new ConflictException(
          "La caja cerrada no tiene un resumen conservado válido. Revisá sus datos antes de imprimir.",
        );
      // Los cierres usan el resumen conservado; las abiertas calculan la foto de esta lectura.
      const summary = cashDocumentSummary(
        closed ? stored : await cashSummary(c, row),
      );
      const [movements] = await c.execute<RowDataPacket[]>(
        "SELECT Id AS id,Fecha AS date,Tipo AS type,Medio_Pago AS method,Monto AS amount,Motivo AS reason,Id_Pago_Cte AS paymentId,Id_Cobro_Minorista AS collectionId,Id_Reintegro AS refundId FROM Movimiento_Caja WHERE Id_Caja_Turno=? ORDER BY Fecha,Id",
        [id],
      );
      const result = {
        id,
        kind: closed ? "cierre" : "arqueo",
        asOf,
        local: Number(row.Local),
        userId: String(row.Id_Usuario),
        username: String(row.username),
        responsibleName:
          [row.firstName, row.lastName].filter(Boolean).join(" ") || null,
        openedAt: new Date(row.Fecha_Apertura).toISOString(),
        closedAt: closed ? new Date(row.Fecha_Cierre).toISOString() : null,
        fund: String(row.Fondo_Inicial),
        declared:
          closed && row.Efectivo_Declarado !== null
            ? String(row.Efectivo_Declarado)
            : null,
        difference:
          closed && row.Diferencia !== null ? String(row.Diferencia) : null,
        openingNote: String(row.Observacion ?? ""),
        closingNote: closed ? String(stored.note ?? "") : null,
        summary,
        movements: movements.map((m) => ({
          id: Number(m.id),
          occurredAt: new Date(m.date).toISOString(),
          type: String(m.type),
          method: String(m.method),
          amount: String(m.amount),
          reason: String(m.reason),
          paymentId: m.paymentId === null ? null : Number(m.paymentId),
          collectionId: m.collectionId === null ? null : Number(m.collectionId),
          refundId: m.refundId === null ? null : Number(m.refundId),
        })),
      };
      await c.commit();
      return result;
    } catch (error) {
      await c.rollback();
      throw error;
    } finally {
      c.release();
    }
  }
}
