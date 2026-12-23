// #==========# TABLAS ORIGINALES, CUENTA BLOQUEADA Y OPERACIONES ATÓMICAS #==========#
import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type {
  PoolConnection,
  RowDataPacket,
  ResultSetHeader,
} from "mysql2/promise";
import { DatabaseService } from "../database/database.service.js";
import { ROLE_CODES } from "../auth/roles.js";
import { writeAudit, type AuditModule } from "../audit/audit.writer.js";
import {
  SUPPLIER_ROLES,
  SUPPLIER_METHODS,
  MAX_MONEY,
  supplierCents,
  supplierAmount,
  supplierToday,
  type SupplierInput,
  type SupplierFinancial,
  type supplierQuery,
  type SupplierOperation,
} from "./suppliers.validation.js";
const PENDING =
  "f.Monto-COALESCE((SELECT SUM(ap.Monto) FROM Aplicacion_Cuenta_Proveedor ap WHERE ap.Id_Factura=f.Id),0.00)";
const SELECT = `SELECT p.Id AS id,p.Razon_Social AS name,CAST(p.CUIT AS CHAR) AS cuit,p.\`Dirección\` AS address,p.\`Teléfono\` AS phone,p.Mail AS email,p.Contacto AS contact,e.activo AS active,a.Id AS accountId,COALESCE(a.Monto_total,0.00) AS balance,
 COALESCE((SELECT SUM(GREATEST(0,${PENDING})) FROM Factura f WHERE f.Id_Proveedor=p.Id AND f.Fecha_Vencimiento<?),0.00) AS overdueBalance
 FROM Proveedor p JOIN proveedor_estado e ON e.proveedor_id=p.Id JOIN Cuenta_Con_Proveedor a ON a.Id_Proveedor=p.Id`;
const normalized = (r: RowDataPacket) => {
  const value = supplierCents(String(r.balance));
  return {
    ...r,
    id: Number(r.id),
    accountId: Number(r.accountId),
    active: Boolean(r.active),
    balance: supplierAmount(value),
    debt: supplierAmount(value > 0n ? value : 0n),
    credit: supplierAmount(value < 0n ? -value : 0n),
    overdueBalance: String(r.overdueBalance),
  };
};
const MODULES: Record<SupplierOperation, AuditModule> = {
  invoice: "facturas_proveedores",
  payment: "pagos_proveedores",
  credit: "notas_credito_proveedores",
};
@Injectable()
export class SuppliersRepository {
  constructor(private readonly db: DatabaseService) {}
  async transaction<T>(actor: string, work: (c: PoolConnection) => Promise<T>) {
    const c = await this.db.pool.getConnection();
    try {
      await c.query("SET TRANSACTION ISOLATION LEVEL READ COMMITTED");
      await c.beginTransaction();
      const [actors] = await c.execute<RowDataPacket[]>(
        "SELECT u.Id,u.Id_Rol,s.activo FROM Usuario u JOIN usuario_seguridad s ON s.usuario_id=u.Id WHERE u.Id=? FOR UPDATE",
        [actor],
      );
      const [roles] = await c.execute<RowDataPacket[]>(
        "SELECT `Descripción` AS name FROM Rol WHERE Id=?",
        [actors[0]?.Id_Rol ?? null],
      );
      if (
        !actors[0]?.activo ||
        !SUPPLIER_ROLES.includes(ROLE_CODES[roles[0]?.name])
      )
        throw new ForbiddenException(
          "Tu cuenta no puede administrar proveedores.",
        );
      const result = await work(c);
      await c.commit();
      return result;
    } catch (error) {
      await c.rollback();
      const code = (error as { code?: string }).code;
      if (code === "ER_DUP_ENTRY")
        throw new ConflictException(
          "Ya existe ese CUIT o número de comprobante para el proveedor. Revisá también los registros dados de baja.",
        );
      if (["ER_LOCK_DEADLOCK", "ER_LOCK_WAIT_TIMEOUT"].includes(code ?? ""))
        throw new ConflictException(
          "Otra operación está modificando la cuenta. Volvé a intentar.",
        );
      throw error;
    } finally {
      c.release();
    }
  }
  async get(id: number, c?: PoolConnection) {
    const [rows] = await (c ?? this.db.pool).execute<RowDataPacket[]>(
      SELECT + " WHERE p.Id=?",
      [supplierToday(), id],
    );
    if (!rows[0]) throw new NotFoundException("No se encontró el proveedor.");
    return normalized(rows[0]);
  }
  private async lock(c: PoolConnection, id: number) {
    const [rows] = await c.execute<RowDataPacket[]>(
      "SELECT p.Id,e.activo,COALESCE(a.Monto_total,0.00) AS balance,a.Id AS accountId FROM Proveedor p JOIN proveedor_estado e ON e.proveedor_id=p.Id JOIN Cuenta_Con_Proveedor a ON a.Id_Proveedor=p.Id WHERE p.Id=? FOR UPDATE",
      [id],
    );
    if (!rows[0]) throw new NotFoundException("No se encontró el proveedor.");
    return rows[0];
  }
  async list(q: ReturnType<typeof supplierQuery>) {
    const conditions: string[] = [],
      params: (string | number)[] = [supplierToday()];
    if (q.search) {
      conditions.push(
        "(LOCATE(?,p.Razon_Social)>0 OR LOCATE(?,CAST(p.CUIT AS CHAR))>0)",
      );
      params.push(q.search, q.search);
    }
    if (q.active !== "all") {
      conditions.push("e.activo=?");
      params.push(q.active === "true" ? 1 : 0);
    }
    if (q.debt === "pending") conditions.push("a.Monto_total>0");
    if (q.debt === "clear") conditions.push("COALESCE(a.Monto_total,0)=0");
    if (q.debt === "credit") conditions.push("a.Monto_total<0");
    const sql =
      SELECT +
      (conditions.length ? " WHERE " + conditions.join(" AND ") : "") +
      (q.debt === "overdue" ? " HAVING overdueBalance>0" : "");
    const [rows] = await this.db.pool.query<RowDataPacket[]>(
      sql + " ORDER BY p.Razon_Social,p.Id LIMIT ? OFFSET ?",
      [...params, q.pageSize, (q.page - 1) * q.pageSize],
    );
    const [count] = await this.db.pool.query<RowDataPacket[]>(
      "SELECT COUNT(*) AS total FROM (" + sql + ") filtered",
      params,
    );
    return {
      items: rows.map(normalized),
      total: Number(count[0].total),
      page: q.page,
      pageSize: q.pageSize,
    };
  }
  save(actor: string, input: SupplierInput, id?: number) {
    return this.transaction(actor, async (c) => {
      let before: Record<string, unknown> | undefined;
      if (id !== undefined) {
        await this.lock(c, id);
        before = await this.get(id, c);
      }
      const values = [
        input.name,
        input.cuit,
        input.address,
        input.phone,
        input.email,
        input.contact,
      ];
      if (id === undefined) {
        const [created] = await c.execute<ResultSetHeader>(
          "INSERT INTO Proveedor(Razon_Social,CUIT,`Dirección`,`Teléfono`,Mail,Contacto) VALUES (?,?,?,?,?,?)",
          values,
        );
        id = created.insertId;
        await c.execute(
          "INSERT INTO proveedor_estado(proveedor_id) VALUES (?)",
          [id],
        );
        await c.execute(
          "INSERT INTO Cuenta_Con_Proveedor(Id_Proveedor,Monto_total) VALUES (?,0.00)",
          [id],
        );
      } else
        await c.execute(
          "UPDATE Proveedor SET Razon_Social=?,CUIT=?,`Dirección`=?,`Teléfono`=?,Mail=?,Contacto=? WHERE Id=?",
          [...values, id],
        );
      const after = await this.get(id, c);
      await writeAudit(
        c,
        actor,
        "proveedores",
        before ? "editar" : "crear",
        id,
        before,
        after,
      );
      return after;
    });
  }
  status(actor: string, id: number, active: boolean) {
    return this.transaction(actor, async (c) => {
      const account = await this.lock(c, id);
      if (!active && supplierCents(String(account.balance)) !== 0n)
        throw new ConflictException(
          "Para dar de baja el proveedor, la deuda y el saldo a favor deben estar en cero.",
        );
      const before = await this.get(id, c);
      await c.execute(
        "UPDATE proveedor_estado SET activo=? WHERE proveedor_id=?",
        [active ? 1 : 0, id],
      );
      const after = await this.get(id, c);
      if (before.active !== active)
        await writeAudit(
          c,
          actor,
          "proveedores",
          active ? "activar" : "desactivar",
          id,
          before,
          after,
        );
      return after;
    });
  }
  // #==========# APLICACIONES INCREMENTALES: NO REESCRIBIR IMPUTACIONES HISTÓRICAS #==========#
  private async allocate(
    c: PoolConnection,
    supplierId: number,
    kind: "payment" | "credit",
    sourceId: number,
    amount: string,
    invoiceId: number | null = null,
    paymentDate?: string,
  ) {
    const key =
      kind === "payment" ? "Id_Pago_Proveedor" : "Id_Nota_Credito_Proveedor";
    const [used] = await c.execute<RowDataPacket[]>(
      `SELECT COALESCE(SUM(Monto),0.00) AS total FROM Aplicacion_Cuenta_Proveedor WHERE ${key}=?`,
      [sourceId],
    );
    let remaining =
      supplierCents(amount) - supplierCents(String(used[0].total));
    if (remaining <= 0n) return 0n;
    const [invoices] = await c.execute<RowDataPacket[]>(
      `SELECT f.Id,${PENDING} AS pending FROM Factura f WHERE f.Id_Proveedor=? ${paymentDate ? "AND f.`Fecha_emisión`<=?" : ""} HAVING pending>0 ORDER BY (f.Id=?) DESC,f.\`Fecha_emisión\`,f.Id`,
      [supplierId, ...(paymentDate ? [paymentDate] : []), invoiceId ?? 0],
    );
    for (const invoice of invoices) {
      if (remaining === 0n) break;
      const pending = supplierCents(String(invoice.pending)),
        applied = remaining < pending ? remaining : pending;
      if (applied <= 0n) continue;
      await c.execute(
        `INSERT INTO Aplicacion_Cuenta_Proveedor(Id_Factura,${key},Monto) VALUES (?,?,?) ON DUPLICATE KEY UPDATE Monto=Monto+?`,
        [
          invoice.Id,
          sourceId,
          supplierAmount(applied),
          supplierAmount(applied),
        ],
      );
      remaining -= applied;
    }
    return remaining;
  }
  private async applyCredit(c: PoolConnection, supplierId: number) {
    const [notes] = await c.execute<RowDataPacket[]>(
      "SELECT n.Id,n.Monto,n.Id_Factura_Origen FROM Nota_Credito_Proveedor n WHERE n.Id_Proveedor=? AND n.Monto>COALESCE((SELECT SUM(ap.Monto) FROM Aplicacion_Cuenta_Proveedor ap WHERE ap.Id_Nota_Credito_Proveedor=n.Id),0.00) ORDER BY n.Fecha,n.Id",
      [supplierId],
    );
    for (const note of notes)
      await this.allocate(
        c,
        supplierId,
        "credit",
        note.Id,
        String(note.Monto),
        note.Id_Factura_Origen,
      );
  }
  financial(actor: string, supplierId: number, input: SupplierFinancial) {
    return this.transaction(actor, async (c) => {
      const [previous] = await c.execute<RowDataPacket[]>(
        "SELECT modulo,detalle FROM auditoria_eventos WHERE actor_id=? AND modulo IN ('facturas_proveedores','pagos_proveedores','notas_credito_proveedores') AND JSON_UNQUOTE(JSON_EXTRACT(detalle,'$.after.requestId'))=? LIMIT 1",
        [actor, input.requestId],
      );
      if (previous.length) {
        const detail =
          typeof previous[0].detalle === "string"
            ? JSON.parse(previous[0].detalle)
            : previous[0].detalle;
        const result = detail.after;
        if (
          result.supplierId !== supplierId ||
          previous[0].modulo !== MODULES[input.kind] ||
          !Object.entries(input).every(
            ([key, value]) => result.input?.[key] === value,
          )
        )
          throw new ConflictException(
            "Ese identificador ya se usó para otra operación.",
          );
        return { ...result, replayed: true };
      }
      const account = await this.lock(c, supplierId);
      if (!account.activo)
        throw new ConflictException(
          "Reactivá el proveedor antes de registrar movimientos.",
        );
      const old = supplierCents(String(account.balance)),
        amount = supplierCents(input.amount);
      if (input.kind === "payment" && (old <= 0n || amount > old))
        throw new ConflictException(
          "El pago no puede superar la deuda pendiente. El saldo a favor se aplica antes de pagar.",
        );
      const balance = old + (input.kind === "invoice" ? amount : -amount);
      if (balance > MAX_MONEY || balance < -MAX_MONEY)
        throw new ConflictException(
          "El saldo supera la capacidad DECIMAL de la cuenta.",
        );
      if (input.invoiceId !== null) {
        const [invoices] = await c.execute<RowDataPacket[]>(
          "SELECT Id FROM Factura WHERE Id=? AND Id_Proveedor=?",
          [input.invoiceId, supplierId],
        );
        if (!invoices.length)
          throw new ConflictException(
            "La factura de origen no pertenece a este proveedor.",
          );
      }
      let id: number;
      if (input.kind === "invoice") {
        const [row] = await c.execute<ResultSetHeader>(
          "INSERT INTO Factura(Numero,Monto,Id_Proveedor,`Fecha_emisión`,Fecha_Vencimiento) VALUES (?,?,?,?,?)",
          [input.number, input.amount, supplierId, input.date, input.dueDate],
        );
        id = row.insertId;
        await this.applyCredit(c, supplierId);
      } else if (input.kind === "payment") {
        const [row] = await c.execute<ResultSetHeader>(
          "INSERT INTO Pago_a_Proveedor(Id_Proveedor,Nro_Recibo,Monto,Fecha,Tipo_Pago,Id_Usuario) VALUES (?,?,?,?,?,?)",
          [
            supplierId,
            input.receipt,
            input.amount,
            input.date,
            SUPPLIER_METHODS[input.method!],
            actor,
          ],
        );
        id = row.insertId;
        const unapplied = await this.allocate(
          c,
          supplierId,
          "payment",
          id,
          input.amount,
          null,
          input.date,
        );
        if (unapplied > 0n)
          throw new ConflictException(
            "El pago tiene fecha anterior a las facturas que necesita cancelar.",
          );
      } else {
        const [row] = await c.execute<ResultSetHeader>(
          "INSERT INTO Nota_Credito_Proveedor(Id_Proveedor,Numero,Fecha,Id_Factura_Origen,Monto,Motivo,Id_Usuario,Request_Id,Creada_En) VALUES (?,?,?,?,?,?,?,?,?)",
          [
            supplierId,
            input.number,
            input.date,
            input.invoiceId,
            input.amount,
            input.reason,
            actor,
            input.requestId,
            new Date().toISOString().slice(0, 23).replace("T", " "),
          ],
        );
        id = row.insertId;
        await this.allocate(
          c,
          supplierId,
          "credit",
          id,
          input.amount,
          input.invoiceId,
        );
      }
      await c.execute(
        "UPDATE Cuenta_Con_Proveedor SET Monto_total=? WHERE Id_Proveedor=?",
        [supplierAmount(balance), supplierId],
      );
      const result = {
        id,
        supplierId,
        kind: input.kind,
        number: input.number ?? String(input.receipt),
        amount: input.amount,
        date: input.date,
        dueDate: input.dueDate,
        invoiceId: input.invoiceId,
        method: input.method,
        reason: input.reason,
        balance: supplierAmount(balance),
        requestId: input.requestId,
        input,
      };
      await writeAudit(
        c,
        actor,
        MODULES[input.kind],
        input.kind === "payment" ? "pagar" : "crear",
        id,
        { supplierId, balance: supplierAmount(old) },
        result,
      );
      return { ...result, replayed: false };
    });
  }
  private historySql() {
    return `SELECT f.Id AS id,'invoice' AS kind,f.Numero AS number,f.Monto AS amount,DATE_FORMAT(f.\`Fecha_emisión\`,'%Y-%m-%d') AS date,DATE_FORMAT(f.Fecha_Vencimiento,'%Y-%m-%d') AS dueDate,${PENDING} AS pending,NULL AS method,NULL AS reason,NULL AS invoiceId FROM Factura f WHERE f.Id_Proveedor=?
 UNION ALL SELECT p.Id,'payment',CAST(p.Nro_Recibo AS CHAR CHARACTER SET utf8mb4) COLLATE utf8mb4_unicode_ci,p.Monto,DATE_FORMAT(p.Fecha,'%Y-%m-%d'),NULL,0.00,p.Tipo_Pago,NULL,NULL FROM Pago_a_Proveedor p WHERE p.Id_Proveedor=?
 UNION ALL SELECT n.Id,'credit',n.Numero,n.Monto,DATE_FORMAT(n.Fecha,'%Y-%m-%d'),NULL,n.Monto-COALESCE((SELECT SUM(ap.Monto) FROM Aplicacion_Cuenta_Proveedor ap WHERE ap.Id_Nota_Credito_Proveedor=n.Id),0.00),NULL,n.Motivo,n.Id_Factura_Origen FROM Nota_Credito_Proveedor n WHERE n.Id_Proveedor=?`;
  }
  async history(id: number, q: ReturnType<typeof supplierQuery>) {
    await this.get(id);
    const conditions: string[] = [],
      params: (string | number)[] = [id, id, id];
    if (q.kind !== "all") {
      conditions.push("d.kind=?");
      params.push(q.kind);
    }
    if (q.search) {
      conditions.push("LOCATE(?,d.number)>0");
      params.push(q.search);
    }
    if (q.from) {
      conditions.push("d.date>=?");
      params.push(q.from);
    }
    if (q.to) {
      conditions.push("d.date<=?");
      params.push(q.to);
    }
    const from =
      " FROM (" +
      this.historySql() +
      ") d" +
      (conditions.length ? " WHERE " + conditions.join(" AND ") : "");
    const [items] = await this.db.pool.query<RowDataPacket[]>(
      "SELECT *" +
        from +
        " ORDER BY d.date DESC,d.kind,d.id DESC LIMIT ? OFFSET ?",
      [...params, q.pageSize, (q.page - 1) * q.pageSize],
    );
    const [count] = await this.db.pool.query<RowDataPacket[]>(
      "SELECT COUNT(*) AS total" + from,
      params,
    );
    return {
      items,
      total: Number(count[0].total),
      page: q.page,
      pageSize: q.pageSize,
    };
  }
  async applications(supplierId: number, kind: SupplierOperation, id: number) {
    const table =
      kind === "invoice"
        ? "Factura"
        : kind === "payment"
          ? "Pago_a_Proveedor"
          : "Nota_Credito_Proveedor";
    const [owner] = await this.db.pool.execute<RowDataPacket[]>(
      `SELECT Id FROM ${table} WHERE Id=? AND Id_Proveedor=?`,
      [id, supplierId],
    );
    if (!owner.length)
      throw new NotFoundException(
        "No se encontró ese comprobante del proveedor.",
      );
    const key =
      kind === "invoice"
        ? "Id_Factura"
        : kind === "payment"
          ? "Id_Pago_Proveedor"
          : "Id_Nota_Credito_Proveedor";
    const [rows] = await this.db.pool.execute<RowDataPacket[]>(
      `SELECT ap.Id AS id,ap.Id_Factura AS invoiceId,f.Numero AS invoiceNumber,ap.Id_Pago_Proveedor AS paymentId,ap.Id_Nota_Credito_Proveedor AS creditId,ap.Monto AS amount FROM Aplicacion_Cuenta_Proveedor ap JOIN Factura f ON f.Id=ap.Id_Factura WHERE ap.${key}=? ORDER BY ap.Id`,
      [id],
    );
    return rows;
  }
}
