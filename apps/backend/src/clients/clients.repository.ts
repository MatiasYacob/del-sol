// #==========# CLIENTES, CUENTAS Y PAGOS EN LA MISMA TRANSACCIÓN #==========#
import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type {
  PoolConnection,
  ResultSetHeader,
  RowDataPacket,
} from "mysql2/promise";
import { lockTill, postCash } from "../sales/cash.core.js";
import { DatabaseService } from "../database/database.service.js";
import { ROLE_CODES } from "../auth/roles.js";
import { writeAudit } from "../audit/audit.writer.js";
import {
  BALANCE_ROLES,
  CLIENT_ROLES,
  amountString,
  cents,
} from "./clients.validation.js";
import type {
  ClientInput,
  FinancialInput,
  clientQuery,
} from "./clients.validation.js";
import type { auditQuery } from "../audit/audit.query.js";

import type { DebtCharge } from "./clients.overdue.js";
import { overdueStatus } from "./clients.overdue.js";

// #==========# CARGOS: SALDO INICIAL + REMITOS; COBROS: PAGO_CTE #==========#
const PAID_SQL = `((SELECT COALESCE(SUM(p.Monto),0.00) FROM Pago_Cte p LEFT JOIN movimiento_correccion k ON k.pago_id=p.Id
 WHERE p.ID_Cuenta_Cte=a.Id AND p.ID_Cliente=c.id AND COALESCE(k.anulado,0)=0)
 -(SELECT COALESCE(SUM(n.Monto_Total-n.Monto_Aplicado_Cuenta),0.00) FROM Nota_Credito n JOIN Remito r ON r.Id=n.Id_Remito WHERE r.Id_Cliente=c.id))`;
const RETURNED_SQL = `(SELECT COALESCE(SUM(n.Monto_Total),0.00) FROM Nota_Credito n WHERE n.Id_Remito=r.Id)`;
const CHARGES_SQL = `JSON_MERGE_PRESERVE(
 COALESCE((SELECT JSON_ARRAYAGG(JSON_OBJECT('id',e.id,'kind','opening','dateMs',e.fecha_ms,
 'amount',CAST(COALESCE(k.monto,JSON_UNQUOTE(JSON_EXTRACT(e.detalle,'$.after.amount'))) AS CHAR)))
 FROM auditoria_eventos e LEFT JOIN movimiento_correccion k ON k.evento_id=e.id
 WHERE e.modulo='cuentas_clientes' AND e.accion='saldo_inicial' AND e.registro_id=a.Id AND COALESCE(k.anulado,0)=0),JSON_ARRAY()),
 COALESCE((SELECT JSON_ARRAYAGG(JSON_OBJECT('id',r.Id,'kind','sale','dateMs',o.fecha_ms,'amount',CAST(r.Monto_Total-${RETURNED_SQL} AS CHAR)))
 FROM Remito r JOIN remito_operacion o ON o.remito_id=r.Id LEFT JOIN movimiento_correccion k ON k.remito_id=r.Id
 WHERE r.Id_Cliente=c.id AND COALESCE(k.anulado,0)=0),JSON_ARRAY()))`;
const EXPIRED_CHARGES_SQL = `((SELECT COALESCE(SUM(COALESCE(k.monto,CAST(JSON_UNQUOTE(JSON_EXTRACT(e.detalle,'$.after.amount')) AS DECIMAL(22,2)))),0.00)
 FROM auditoria_eventos e LEFT JOIN movimiento_correccion k ON k.evento_id=e.id
 WHERE e.modulo='cuentas_clientes' AND e.accion='saldo_inicial' AND e.registro_id=a.Id AND COALESCE(k.anulado,0)=0 AND e.fecha_ms<?)
 +(SELECT COALESCE(SUM(r.Monto_Total-${RETURNED_SQL}),0.00) FROM Remito r JOIN remito_operacion o ON o.remito_id=r.Id
 LEFT JOIN movimiento_correccion k ON k.remito_id=r.Id WHERE r.Id_Cliente=c.id AND COALESCE(k.anulado,0)=0 AND o.fecha_ms<?))`;

const SELECT_CLIENT = `SELECT c.id,c.Nombre AS name,CAST(c.CUIT AS CHAR) AS cuit,c.\`Dirección\` AS address,
 c.\`Teléfono\` AS phone,c.Mail AS email,COALESCE(c.Estado,0) AS active,c.Id_Zona AS zoneId,
 z.\`Descripción\` AS zone,a.Id AS accountId,a.Saldo AS balance,
 ${CHARGES_SQL} AS debtCharges, ${PAID_SQL} AS totalPaid
 FROM Cliente c JOIN Zona z ON z.Id=c.Id_Zona JOIN Cuenta_Cte a ON a.ID_Cliente=c.id`;
type Query = ReturnType<typeof clientQuery>;
const normalized = (row: RowDataPacket, now = Date.now()) => {
  const { debtCharges, totalPaid, ...client } = row;
  const charges: DebtCharge[] =
    typeof debtCharges === "string"
      ? JSON.parse(debtCharges)
      : (debtCharges ?? []);
  return {
    ...client,
    id: Number(row.id),
    accountId: Number(row.accountId),
    balance: String(row.balance),
    active: Boolean(row.active),
    ...overdueStatus(
      String(row.balance),
      charges,
      String(totalPaid ?? "0.00"),
      now,
    ),
  } as RowDataPacket & {
    id: number;
    active: boolean;
    accountId: number;
    balance: string;
  };
};

@Injectable()
export class ClientsRepository {
  constructor(private readonly db: DatabaseService) {}
  async transaction<T>(
    actorId: string,
    work: (connection: PoolConnection, role: string) => Promise<T>,
  ) {
    const connection = await this.db.pool.getConnection();
    try {
      await connection.query("SET TRANSACTION ISOLATION LEVEL READ COMMITTED");
      await connection.beginTransaction();
      const [actors] = await connection.execute<RowDataPacket[]>(
        "SELECT u.Id,u.Id_Rol,s.activo FROM Usuario u JOIN usuario_seguridad s ON s.usuario_id=u.Id WHERE u.Id=? FOR UPDATE",
        [actorId],
      );
      if (!actors[0]?.activo)
        throw new ForbiddenException("Tu cuenta ya no está activa.");
      const [roles] = await connection.execute<RowDataPacket[]>(
        "SELECT `Descripción` AS description FROM Rol WHERE Id=?",
        [actors[0].Id_Rol],
      );
      const role = ROLE_CODES[roles[0]?.description];
      if (!role || !CLIENT_ROLES.includes(role))
        throw new ForbiddenException(
          "Tu cuenta ya no puede administrar clientes.",
        );
      const result = await work(connection, role);
      await connection.commit();
      return result;
    } catch (error) {
      await connection.rollback();
      const code = (error as { code?: string }).code;
      if (
        code === "ER_DUP_ENTRY" &&
        !String((error as { sqlMessage?: string }).sqlMessage ?? "").includes(
          "uq_cliente_cuit",
        )
      )
        throw new ConflictException(
          "El registro ya existe o se superpone con otra operación. Actualizá el listado.",
        );
      if (code === "ER_DUP_ENTRY")
        throw new ConflictException(
          "Ese CUIT ya está registrado. Consultá también los clientes dados de baja.",
        );
      if (["ER_LOCK_DEADLOCK", "ER_LOCK_WAIT_TIMEOUT"].includes(code ?? ""))
        throw new ConflictException(
          "Otra operación está modificando estos datos. Volvé a intentar.",
        );
      throw error;
    } finally {
      connection.release();
    }
  }
  async zones(q: Query, subzones = false) {
    const conditions: string[] = [],
      params: (string | number)[] = [];
    if (q.search) {
      conditions.push(
        subzones ? "LOCATE(?,s.Descripcion)>0" : "LOCATE(?,z.`Descripción`)>0",
      );
      params.push(q.search);
    }
    if (q.zoneId !== undefined) {
      conditions.push(subzones ? "s.Id_Zona=?" : "z.Id=?");
      params.push(q.zoneId);
    }
    const from = subzones
      ? "SubZona s JOIN Zona z ON z.Id=s.Id_Zona"
      : "Zona z";
    const columns = subzones
      ? "s.Id AS id,s.Descripcion AS description,s.Id_Zona AS zoneId,z.`Descripción` AS zone"
      : "z.Id AS id,z.`Descripción` AS description";
    const where = conditions.length ? " WHERE " + conditions.join(" AND ") : "";
    const [items] = await this.db.pool.query<RowDataPacket[]>(
      `SELECT ${columns} FROM ${from}${where} ORDER BY ${subzones ? "s" : "z"}.Id DESC LIMIT ? OFFSET ?`,
      [...params, q.pageSize, (q.page - 1) * q.pageSize],
    );
    const [count] = await this.db.pool.query<RowDataPacket[]>(
      `SELECT COUNT(*) AS total FROM ${from}${where}`,
      params,
    );
    return {
      items,
      total: Number(count[0].total),
      page: q.page,
      pageSize: q.pageSize,
    };
  }
  async zone(connection: PoolConnection, id: number) {
    const [rows] = await connection.execute<RowDataPacket[]>(
      "SELECT Id AS id,`Descripción` AS description FROM Zona WHERE Id=?",
      [id],
    );
    if (!rows.length) throw new NotFoundException("No se encontró la zona.");
    return rows[0];
  }
  async saveZone(
    connection: PoolConnection,
    actorId: string,
    description: string,
    id?: number,
    zoneId?: number,
  ) {
    const table = zoneId === undefined ? "Zona" : "SubZona",
      column = zoneId === undefined ? "`Descripción`" : "Descripcion";
    let before: RowDataPacket | undefined;
    if (zoneId !== undefined) await this.zone(connection, zoneId);
    if (id !== undefined) {
      const [rows] = await connection.execute<RowDataPacket[]>(
        `SELECT Id AS id,${column} AS description${zoneId === undefined ? "" : ",Id_Zona AS zoneId"} FROM ${table} WHERE Id=? FOR UPDATE`,
        [id],
      );
      if (!rows.length)
        throw new NotFoundException("No se encontró la zona o subzona.");
      before = rows[0];
      await connection.execute(
        `UPDATE ${table} SET ${column}=?${zoneId === undefined ? "" : ",Id_Zona=?"} WHERE Id=?`,
        zoneId === undefined ? [description, id] : [description, zoneId, id],
      );
    } else {
      const [row] = await connection.execute<ResultSetHeader>(
        `INSERT INTO ${table} (${column}${zoneId === undefined ? "" : ",Id_Zona"}) VALUES (?${zoneId === undefined ? "" : ",?"})`,
        zoneId === undefined ? [description] : [description, zoneId],
      );
      id = row.insertId;
    }
    const after = {
      id,
      description,
      ...(zoneId === undefined ? {} : { zoneId }),
    };
    await writeAudit(
      connection,
      actorId,
      zoneId === undefined ? "zonas" : "subzonas",
      before ? "editar" : "crear",
      id,
      before,
      after,
    );
    return after;
  }
  async list(q: Query) {
    const now = Date.now();
    const conditions: string[] = [],
      params: (string | number)[] = [];
    if (q.search) {
      conditions.push(
        "(LOCATE(?,c.Nombre)>0 OR LOCATE(?,CAST(c.CUIT AS CHAR))>0 OR LOCATE(?,c.Mail)>0 OR LOCATE(?,c.`Teléfono`)>0)",
      );
      params.push(q.search, q.search, q.search, q.search);
    }
    if (q.zone) {
      conditions.push("LOCATE(?,z.`Descripción`)>0");
      params.push(q.zone);
    }
    if (q.zoneId !== undefined) {
      conditions.push("c.Id_Zona=?");
      params.push(q.zoneId);
    }
    if (q.active !== "all") {
      conditions.push("COALESCE(c.Estado,0)=?");
      params.push(q.active === "true" ? 1 : 0);
    }
    if (q.debt === "overdue") {
      conditions.push(`a.Saldo>0 AND (${EXPIRED_CHARGES_SQL}-${PAID_SQL})>0`);
      params.push(
        now - 30 * 24 * 60 * 60 * 1000,
        now - 30 * 24 * 60 * 60 * 1000,
      );
    } else if (q.debt !== "all")
      conditions.push(q.debt === "pending" ? "a.Saldo>0" : "a.Saldo=0");
    const where = conditions.length ? " WHERE " + conditions.join(" AND ") : "";
    const [items] = await this.db.pool.query<RowDataPacket[]>(
      SELECT_CLIENT + where + " ORDER BY c.id DESC LIMIT ? OFFSET ?",
      [...params, q.pageSize, (q.page - 1) * q.pageSize],
    );
    const [count] = await this.db.pool.query<RowDataPacket[]>(
      "SELECT COUNT(*) AS total FROM Cliente c JOIN Zona z ON z.Id=c.Id_Zona JOIN Cuenta_Cte a ON a.ID_Cliente=c.id" +
        where,
      params,
    );
    return {
      items: items.map((row) => normalized(row, now)),
      total: Number(count[0].total),
      page: q.page,
      pageSize: q.pageSize,
    };
  }
  async get(id: number, connection?: PoolConnection, lock = false) {
    if (lock) {
      const [rows] = await connection!.execute<RowDataPacket[]>(
        "SELECT id FROM Cliente WHERE id=? FOR UPDATE",
        [id],
      );
      if (!rows.length)
        throw new NotFoundException("No se encontró el cliente.");
      await connection!.execute(
        "SELECT Id FROM Cuenta_Cte WHERE ID_Cliente=? FOR UPDATE",
        [id],
      );
    }
    const [rows] = await (connection ?? this.db.pool).execute<RowDataPacket[]>(
      SELECT_CLIENT + " WHERE c.id=?",
      [id],
    );
    if (!rows.length)
      throw new NotFoundException(
        "No se encontró el cliente o su cuenta corriente.",
      );
    return normalized(rows[0]);
  }
  async pendingSale(
    connection: PoolConnection,
    clientId: number,
    saleId: number,
  ) {
    const [rows] = await connection.execute<RowDataPacket[]>(
      SELECT_CLIENT + " WHERE c.id=?",
      [clientId],
    );
    if (!rows[0]) throw new NotFoundException("Cuenta no encontrada.");
    const raw = rows[0].debtCharges,
      charges = typeof raw === "string" ? JSON.parse(raw) : raw;
    let paid = cents(String(rows[0].totalPaid));
    for (const line of charges.sort(
      (a: any, b: any) =>
        Number(a.dateMs) - Number(b.dateMs) || Number(a.id) - Number(b.id),
    )) {
      const amount = cents(line.amount),
        used = paid < amount ? paid : amount;
      paid -= used;
      if (line.kind === "sale" && Number(line.id) === saleId)
        return amount - used;
    }
    return 0n;
  }
  async save(
    connection: PoolConnection,
    actorId: string,
    input: ClientInput,
    id?: number,
  ) {
    const before =
      id === undefined ? undefined : await this.get(id, connection, true);
    await this.zone(connection, input.zoneId);
    const values = [
      input.name,
      input.cuit,
      input.address,
      input.phone,
      input.email,
      input.zoneId,
    ];
    if (id === undefined) {
      const [row] = await connection.execute<ResultSetHeader>(
        "INSERT INTO Cliente(Nombre,CUIT,`Dirección`,`Teléfono`,Mail,Id_Zona,Estado) VALUES (?,?,?,?,?,?,1)",
        values,
      );
      id = row.insertId;
      await connection.execute(
        "INSERT INTO Cuenta_Cte(ID_Cliente,Saldo) VALUES (?,0.00)",
        [id],
      );
    } else
      await connection.execute(
        "UPDATE Cliente SET Nombre=?,CUIT=?,`Dirección`=?,`Teléfono`=?,Mail=?,Id_Zona=? WHERE id=?",
        [...values, id],
      );
    const after = await this.get(id, connection);
    await writeAudit(
      connection,
      actorId,
      "clientes",
      before ? "editar" : "crear",
      id,
      before,
      after,
    );
    return after;
  }
  async status(
    connection: PoolConnection,
    actorId: string,
    id: number,
    active: boolean,
  ) {
    const before = await this.get(id, connection, true);
    if (!active && cents(before.balance) !== 0n)
      throw new ConflictException(
        "El cliente tiene deuda pendiente. Registrá los pagos antes de darlo de baja.",
      );
    await connection.execute("UPDATE Cliente SET Estado=? WHERE id=?", [
      active ? 1 : 0,
      id,
    ]);
    const after = await this.get(id, connection);
    if (before.active !== active)
      await writeAudit(
        connection,
        actorId,
        "clientes",
        active ? "activar" : "desactivar",
        id,
        before,
        after,
      );
    return after;
  }
  async account(id: number) {
    const client = await this.get(id);
    const [rows] = await this.db.pool.execute<RowDataPacket[]>(
      `SELECT
      EXISTS(SELECT 1 FROM Pago_Cte WHERE ID_Cliente=?) AS hasPayments,
      EXISTS(SELECT 1 FROM auditoria_eventos WHERE modulo='cuentas_clientes' AND accion='saldo_inicial' AND registro_id=?) AS hasOpening`,
      [id, client.accountId],
    );
    return {
      id: client.accountId,
      clientId: id,
      balance: client.balance,
      initialBalanceAvailable:
        client.active &&
        cents(client.balance) === 0n &&
        !rows[0].hasPayments &&
        !rows[0].hasOpening,
    };
  }
  async financial(
    connection: PoolConnection,
    actorId: string,
    role: string,
    clientId: number,
    input: FinancialInput,
    payment: boolean,
  ) {
    if (!payment && !BALANCE_ROLES.includes(role))
      throw new ForbiddenException(
        "Solo Administración General o el Administrador pueden cargar el saldo inicial.",
      );
    const module = payment ? "pagos_clientes" : "cuentas_clientes",
      action = payment ? "pagar" : "saldo_inicial";
    const [replays] = await connection.execute<RowDataPacket[]>(
      "SELECT detalle FROM auditoria_eventos WHERE actor_id=? AND modulo IN ('pagos_clientes','cuentas_clientes','ventas','correcciones_clientes','notas_credito') AND JSON_UNQUOTE(JSON_EXTRACT(detalle,'$.after.requestId'))=? LIMIT 1",
      [actorId, input.requestId],
    );
    if (replays.length) {
      const event =
          typeof replays[0].detalle === "string"
            ? JSON.parse(replays[0].detalle)
            : replays[0].detalle,
        after = event.after;
      if (
        after.clientId !== clientId ||
        after.operation !== action ||
        after.amount !== input.amount ||
        after.method !== input.method ||
        after.reference !== input.reference ||
        after.note !== input.note ||
        after.reason !== input.reason ||
        (input.tillId !== undefined && Number(after.tillId) !== input.tillId)
      )
        throw new ConflictException(
          "Ese identificador de operación ya se usó con otros datos.",
        );
      return { ...after, replayed: true };
    }
    const client = await this.get(clientId, connection, true);
    if (!client.active)
      throw new ConflictException(
        "Reactivá el cliente antes de registrar operaciones.",
      );
    let balance: string,
      paymentId: number | null = null;
    let tillId: number | undefined;
    if (payment) {
      const till = await lockTill(connection, actorId, input.tillId);
      tillId = Number(till.Id);
      if (cents(input.amount) > cents(client.balance))
        throw new ConflictException(
          "El pago supera la deuda pendiente. No se generan saldos a favor en esta versión.",
        );
      balance = amountString(cents(client.balance) - cents(input.amount));
      const [row] = await connection.execute<ResultSetHeader>(
        "INSERT INTO Pago_Cte(ID_Cliente,ID_Cuenta_Cte,Monto,Id_Usuario) VALUES (?,?,?,?)",
        [clientId, client.accountId, input.amount, actorId],
      );
      paymentId = row.insertId;
      await postCash(
        connection,
        actorId,
        tillId!,
        { payment: paymentId },
        input.amount,
        input.method,
        "ingreso",
        `pago:${paymentId}`,
        `Pago de cuenta corriente - ${client.name}`,
      );
    } else {
      const [rows] = await connection.execute<RowDataPacket[]>(
        `SELECT
        EXISTS(SELECT 1 FROM Pago_Cte WHERE ID_Cliente=?) AS hasPayments,
        EXISTS(SELECT 1 FROM auditoria_eventos WHERE modulo='cuentas_clientes' AND accion='saldo_inicial' AND registro_id=?) AS hasOpening`,
        [clientId, client.accountId],
      );
      if (
        cents(client.balance) !== 0n ||
        rows[0].hasPayments ||
        rows[0].hasOpening
      )
        throw new ConflictException(
          "El saldo inicial solo puede cargarse una vez, antes de registrar pagos.",
        );
      balance = input.amount;
    }
    await connection.execute("UPDATE Cuenta_Cte SET Saldo=? WHERE Id=?", [
      balance,
      client.accountId,
    ]);
    const before = {
      clientId,
      clientName: client.name,
      accountId: client.accountId,
      balance: client.balance,
    };
    const after = {
      ...before,
      balance,
      amount: input.amount,
      paymentId,
      tillId,
      method: input.method,
      reference: input.reference,
      note: input.note,
      reason: input.reason,
      requestId: input.requestId,
      operation: action,
    };
    await writeAudit(
      connection,
      actorId,
      module,
      action,
      payment ? paymentId! : client.accountId,
      before,
      after,
    );
    return { ...after, replayed: false };
  }
  async movements(
    clientId: number,
    q: ReturnType<typeof auditQuery>,
    connection?: PoolConnection,
  ) {
    await this.get(clientId, connection);
    const conditions = [
      "e.modulo IN ('cuentas_clientes','pagos_clientes','ventas','correcciones_clientes','notas_credito')",
      "JSON_EXTRACT(e.detalle,'$.after.clientId')=?",
    ];
    const params: (string | number)[] = [clientId];
    if (q.from !== undefined) {
      conditions.push("e.fecha_ms>=?");
      params.push(q.from);
    }
    if (q.to !== undefined) {
      conditions.push("e.fecha_ms<?");
      params.push(q.to);
    }
    if (q.action) {
      conditions.push("e.accion=?");
      params.push(q.action);
    }
    if (q.search) {
      conditions.push(
        "(LOCATE(?,e.actor_nombre)>0 OR LOCATE(?,CAST(e.detalle AS CHAR))>0 OR LOCATE(?,CAST(k.datos AS CHAR))>0)",
      );
      params.push(q.search, q.search, q.search);
    }
    const where = " WHERE " + conditions.join(" AND ");
    const from =
      " FROM auditoria_eventos e LEFT JOIN movimiento_correccion k ON k.evento_id=e.id";
    const [rows] = await (connection ?? this.db.pool).query<RowDataPacket[]>(
      "SELECT e.id,e.fecha_ms AS dateMs,e.actor_nombre AS actorName,e.modulo AS module,e.accion AS action,e.detalle,k.version,k.anulado,k.datos" +
        from +
        where +
        " ORDER BY e.fecha_ms DESC,e.id DESC LIMIT ? OFFSET ?",
      [...params, q.pageSize, (q.page - 1) * q.pageSize],
    );
    const [count] = await (connection ?? this.db.pool).query<RowDataPacket[]>(
      "SELECT COUNT(*) AS total" + from + where,
      params,
    );
    return {
      items: rows.map((row) => {
        const detail =
          typeof row.detalle === "string"
            ? JSON.parse(row.detalle)
            : row.detalle;
        return {
          id: row.id,
          occurredAt: new Date(Number(row.dateMs)).toISOString(),
          actorName: row.actorName,
          module: row.module,
          action: row.action,
          detail,
          current: row.datos
            ? typeof row.datos === "string"
              ? JSON.parse(row.datos)
              : row.datos
            : detail.after,
          version: Number(row.version ?? 0),
          cancelled: Boolean(row.anulado),
          correctable:
            row.module !== "correcciones_clientes" &&
            ["saldo_inicial", "pagar", "crear"].includes(row.action),
        };
      }),
      total: Number(count[0].total),
      page: q.page,
      pageSize: q.pageSize,
    };
  }
}

// Cálculo compartido con reportes; conserva la misma imputación FIFO.
export {
  SELECT_CLIENT as CLIENT_REPORT_SQL,
  normalized as normalizeReportClient,
};
