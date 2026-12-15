// #==========# CONSULTA DE SOLO LECTURA #==========#
import { Injectable, NotFoundException } from "@nestjs/common";
import type { RowDataPacket } from "mysql2/promise";
import { DatabaseService } from "../database/database.service.js";
import type { auditQuery } from "./audit.query.js";

const COLUMNS = `id, fecha_ms AS occurredAtMs, actor_id AS actorId,
  actor_nombre AS actorName, modulo AS module, accion AS action, registro_id AS recordId`;

@Injectable()
export class AuditRepository {
  constructor(private readonly db: DatabaseService) {}

  async list(query: ReturnType<typeof auditQuery>) {
    const conditions: string[] = [],
      params: (string | number)[] = [];
    const add = (sql: string, ...values: (string | number)[]) => {
      conditions.push(sql);
      params.push(...values);
    };
    if (query.from !== undefined) add("fecha_ms>=?", query.from);
    if (query.to !== undefined) add("fecha_ms<?", query.to);
    if (query.actorId !== undefined) add("actor_id=?", query.actorId);
    if (query.user) add("LOCATE(?,actor_nombre)>0", query.user);
    if (query.module) add("modulo=?", query.module);
    if (query.action) add("accion=?", query.action);
    if (query.search)
      add(
        `(LOCATE(?,actor_nombre)>0 OR LOCATE(?,modulo)>0
      OR LOCATE(?,accion)>0 OR LOCATE(?,CAST(registro_id AS CHAR))>0
      OR LOCATE(?,CAST(detalle AS CHAR))>0)`,
        ...Array(5).fill(query.search),
      );
    const where = conditions.length ? " WHERE " + conditions.join(" AND ") : "";
    const [rows] = await this.db.pool.query<RowDataPacket[]>(
      `SELECT ${COLUMNS} FROM auditoria_eventos${where} ORDER BY fecha_ms DESC,id DESC LIMIT ? OFFSET ?`,
      [...params, query.pageSize, (query.page - 1) * query.pageSize],
    );
    const [count] = await this.db.pool.query<RowDataPacket[]>(
      "SELECT COUNT(*) AS total FROM auditoria_eventos" + where,
      params,
    );
    return {
      items: rows.map(this.event),
      total: Number(count[0].total),
      page: query.page,
      pageSize: query.pageSize,
    };
  }

  async get(id: number) {
    const [rows] = await this.db.pool.execute<RowDataPacket[]>(
      `SELECT ${COLUMNS},detalle FROM auditoria_eventos WHERE id=?`,
      [id],
    );
    if (!rows.length) throw new NotFoundException("No se encontró el evento.");
    return {
      ...this.event(rows[0]),
      detail:
        typeof rows[0].detalle === "string"
          ? JSON.parse(rows[0].detalle)
          : rows[0].detalle,
    };
  }

  private event(row: RowDataPacket) {
    return {
      id: row.id,
      occurredAt: new Date(Number(row.occurredAtMs)).toISOString(),
      actorId: row.actorId,
      actorName: row.actorName,
      module: row.module,
      action: row.action,
      recordId: row.recordId,
      result: "confirmado",
    };
  }
}
