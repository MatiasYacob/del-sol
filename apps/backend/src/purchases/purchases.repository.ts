// #==========# ORDEN, RECEPCIÓN Y STOCK EN UNA ÚNICA TRANSACCIÓN #==========#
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
import { writeAudit } from "../audit/audit.writer.js";
import { stockControl } from "../settings/stock-policy.js";
import { ProductsConfig } from "../products/products.config.js";
import {
  PURCHASE_ROLES,
  orderInput,
  receiptInput,
  cancelInput,
  invoiceInput,
  purchaseQuery,
} from "./purchases.validation.js";
type OrderInput = ReturnType<typeof orderInput>;
type ReceiptInput = ReturnType<typeof receiptInput>;
const RECEIVED =
  "COALESCE((SELECT SUM(rd.Cantidad) FROM Recepcion_Compra_Detalle rd WHERE rd.Id_Orden_Detalle=d.Id),0)";
const ORDER = `SELECT o.Id AS id,o.Numero AS number,DATE_FORMAT(o.Fecha_Pedido,'%Y-%m-%d') AS date,o.Id_Proveedor AS supplierId,p.Razon_Social AS supplierName,e.version,e.anulada AS cancelled,e.motivo AS cancelReason,
 (SELECT SUM(d.Cantidad) FROM Orden_Compra_Detalle d WHERE d.Id_Orden_Compra=o.Id) AS ordered,
 COALESCE((SELECT SUM(rd.Cantidad) FROM Recepcion_Compra_Detalle rd WHERE rd.Id_Orden_Compra=o.Id),0) AS received,
 CASE WHEN e.anulada=1 THEN 'cancelled' WHEN NOT EXISTS(SELECT 1 FROM Orden_Compra_Detalle d WHERE d.Id_Orden_Compra=o.Id AND d.Cantidad>${RECEIVED}) THEN 'received' WHEN EXISTS(SELECT 1 FROM Recepcion_Compra r WHERE r.Id_Orden_Compra=o.Id) THEN 'partial' ELSE 'pending' END AS state
 FROM Orden_Compra o JOIN Proveedor p ON p.Id=o.Id_Proveedor JOIN orden_compra_estado e ON e.orden_id=o.Id`;
const RECEIPT = `SELECT r.Id AS id,r.Id_Orden_Compra AS orderId,o.Numero AS orderNumber,o.Id_Proveedor AS supplierId,p.Razon_Social AS supplierName,r.Local AS local,DATE_FORMAT(r.Fecha,'%Y-%m-%d') AS date,r.Comprobante AS reference,r.Observacion AS note,r.Id_Factura AS invoiceId,f.Numero AS invoiceNumber,r.Controla_Stock AS stockTracked,r.Id_Usuario AS actorId FROM Recepcion_Compra r JOIN Orden_Compra o ON o.Id=r.Id_Orden_Compra JOIN Proveedor p ON p.Id=o.Id_Proveedor LEFT JOIN Factura f ON f.Id=r.Id_Factura`;
@Injectable()
export class PurchasesRepository {
  constructor(
    private readonly db: DatabaseService,
    private readonly config: ProductsConfig,
  ) {}
  async transaction<T>(actor: string, work: (c: PoolConnection) => Promise<T>) {
    const c = await this.db.pool.getConnection();
    try {
      await c.query("SET TRANSACTION ISOLATION LEVEL READ COMMITTED");
      await c.beginTransaction();
      const [u] = await c.execute<RowDataPacket[]>(
        "SELECT u.Id_Rol,s.activo FROM Usuario u JOIN usuario_seguridad s ON s.usuario_id=u.Id WHERE u.Id=? FOR UPDATE",
        [actor],
      );
      const [r] = await c.execute<RowDataPacket[]>(
        "SELECT `Descripción` AS name FROM Rol WHERE Id=?",
        [u[0]?.Id_Rol ?? null],
      );
      if (!u[0]?.activo || !PURCHASE_ROLES.includes(ROLE_CODES[r[0]?.name]))
        throw new ForbiddenException("Tu cuenta no puede administrar compras.");
      const result = await work(c);
      await c.commit();
      return result;
    } catch (e) {
      await c.rollback();
      const code = (e as { code?: string }).code;
      if (code === "ER_DUP_ENTRY")
        throw new ConflictException(
          "El número de orden o comprobante ya está registrado.",
        );
      if (["ER_LOCK_DEADLOCK", "ER_LOCK_WAIT_TIMEOUT"].includes(code ?? ""))
        throw new ConflictException(
          "Otra operación está modificando estos datos. Reintentá la misma operación.",
        );
      throw e;
    } finally {
      c.release();
    }
  }
  // Actor bloqueado: una misma identidad no puede confirmarse dos veces en paralelo.
  private async replay(
    c: PoolConnection,
    actor: string,
    input: Record<string, unknown>,
  ) {
    const [rows] = await c.execute<RowDataPacket[]>(
      "SELECT detalle FROM auditoria_eventos WHERE actor_id=? AND modulo='compras' AND JSON_UNQUOTE(JSON_EXTRACT(detalle,'$.after.requestId'))=? LIMIT 1",
      [actor, String(input.requestId)],
    );
    if (!rows.length) return null;
    const detail =
      typeof rows[0].detalle === "string"
        ? JSON.parse(rows[0].detalle)
        : rows[0].detalle;
    if (
      JSON.stringify(detail.after.input) !==
      JSON.stringify(JSON.parse(JSON.stringify(input)))
    ) {
      // MySQL normaliza el orden de claves de JSON; comparar valores canónicos.
      const canonical = (v: any): any =>
        Array.isArray(v)
          ? v.map(canonical)
          : v && typeof v === "object"
            ? Object.fromEntries(
                Object.keys(v)
                  .sort()
                  .map((k) => [k, canonical(v[k])]),
              )
            : v;
      if (
        JSON.stringify(canonical(detail.after.input)) !==
        JSON.stringify(canonical(input))
      )
        throw new ConflictException(
          "Ese identificador ya corresponde a otra operación.",
        );
    }
    return { id: Number(detail.after.id), replayed: true };
  }
  private async audit(
    c: PoolConnection,
    actor: string,
    action: "crear" | "editar" | "anular" | "ingreso",
    id: number,
    input: Record<string, unknown>,
    extra: Record<string, unknown> = {},
  ) {
    await writeAudit(c, actor, "compras", action, id, undefined, {
      id,
      requestId: input.requestId,
      input,
      ...extra,
    });
  }
  async list(q: ReturnType<typeof purchaseQuery>) {
    const where: string[] = [],
      params: (string | number)[] = [];
    if (q.search) {
      where.push(
        "(LOCATE(?,p.Razon_Social)>0 OR LOCATE(?,CAST(o.Numero AS CHAR))>0)",
      );
      params.push(q.search, q.search);
    }
    if (q.from) {
      where.push("o.Fecha_Pedido>=?");
      params.push(q.from);
    }
    if (q.to) {
      where.push("o.Fecha_Pedido<=?");
      params.push(q.to);
    }
    const sql = `SELECT * FROM (${ORDER}${where.length ? " WHERE " + where.join(" AND ") : ""}) orders${q.state !== "all" ? " WHERE state=?" : ""}`;
    if (q.state !== "all") params.push(q.state);
    const [items] = await this.db.pool.query<RowDataPacket[]>(
      sql + " ORDER BY id DESC LIMIT ? OFFSET ?",
      [...params, q.pageSize, (q.page - 1) * q.pageSize],
    );
    const [n] = await this.db.pool.query<RowDataPacket[]>(
      "SELECT COUNT(*) AS total FROM (" + sql + ") counted",
      params,
    );
    return {
      items: items.map((r) => ({
        ...r,
        ordered: Number(r.ordered ?? 0),
        received: Number(r.received ?? 0),
      })),
      total: Number(n[0].total),
      page: q.page,
      pageSize: q.pageSize,
    };
  }
  async get(id: number, c?: PoolConnection) {
    const db = c ?? this.db.pool;
    const [rows] = await db.execute<RowDataPacket[]>(ORDER + " WHERE o.Id=?", [
      id,
    ]);
    if (!rows[0]) throw new NotFoundException("No se encontró la orden.");
    const [items] = await db.execute<RowDataPacket[]>(
      `SELECT d.Id AS id,d.Id_Producto AS productId,p.Código AS code,p.Nombre AS name,d.Cantidad AS quantity,${RECEIVED} AS received,d.Cantidad-${RECEIVED} AS pending FROM Orden_Compra_Detalle d JOIN Produto p ON p.Id=d.Id_Producto WHERE d.Id_Orden_Compra=? ORDER BY d.Id`,
      [id],
    );
    const [receipts] = await db.execute<RowDataPacket[]>(
      RECEIPT + " WHERE r.Id_Orden_Compra=? ORDER BY r.Id DESC",
      [id],
    );
    return {
      ...rows[0],
      ordered: Number(rows[0].ordered),
      received: Number(rows[0].received),
      items: items.map((r) => ({
        id: Number(r.id),
        productId: Number(r.productId),
        code: String(r.code),
        name: String(r.name),
        quantity: Number(r.quantity),
        received: Number(r.received),
        pending: Number(r.pending),
      })),
      receipts,
    };
  }
  private async lockOrder(c: PoolConnection, id: number) {
    const [rows] = await c.execute<RowDataPacket[]>(
      "SELECT o.*,e.anulada,e.version FROM Orden_Compra o JOIN orden_compra_estado e ON e.orden_id=o.Id WHERE o.Id=? FOR UPDATE",
      [id],
    );
    if (!rows[0]) throw new NotFoundException("No se encontró la orden.");
    return rows[0];
  }
  private async activeSupplier(c: PoolConnection, id: number) {
    const [rows] = await c.execute<RowDataPacket[]>(
      "SELECT activo FROM proveedor_estado WHERE proveedor_id=? FOR UPDATE",
      [id],
    );
    if (!rows[0]?.activo)
      throw new ConflictException("Seleccioná un proveedor activo.");
  }
  private async product(c: PoolConnection, id: number) {
    const [rows] = await c.execute<RowDataPacket[]>(
      "SELECT p.Id,p.Código AS code,p.Nombre AS name,e.activo FROM Produto p JOIN producto_estado e ON e.producto_id=p.Id WHERE p.Id=? FOR UPDATE",
      [id],
    );
    if (!rows[0]?.activo)
      throw new ConflictException("Uno de los productos no está activo.");
    return rows[0];
  }
  async save(actor: string, input: OrderInput, id?: number) {
    return this.transaction(actor, async (c) => {
      const identity = {
        operation: id ? "edit" : "create",
        id: id ?? null,
        ...input,
      };
      const previous = await this.replay(c, actor, identity);
      if (previous) return previous;
      await this.activeSupplier(c, input.supplierId);
      if (id) {
        const order = await this.lockOrder(c, id);
        if (order.anulada || order.version !== input.version)
          throw new ConflictException(
            "La orden cambió o fue anulada. Volvé a consultarla.",
          );
        const [r] = await c.execute<RowDataPacket[]>(
          "SELECT Id FROM Recepcion_Compra WHERE Id_Orden_Compra=? LIMIT 1",
          [id],
        );
        if (r.length)
          throw new ConflictException(
            "Una orden con recepciones no se puede editar.",
          );
      }
      for (const line of input.items) await this.product(c, line.productId);
      if (id) {
        await c.execute(
          "UPDATE Orden_Compra SET Numero=?,Fecha_Pedido=?,Id_Proveedor=? WHERE Id=?",
          [input.number, input.date, input.supplierId, id],
        );
        await c.execute(
          "DELETE FROM Orden_Compra_Detalle WHERE Id_Orden_Compra=?",
          [id],
        );
        await c.execute(
          "UPDATE orden_compra_estado SET version=version+1 WHERE orden_id=?",
          [id],
        );
      } else {
        const [r] = await c.execute<ResultSetHeader>(
          "INSERT INTO Orden_Compra(Numero,Fecha_Pedido,Id_Proveedor) VALUES (?,?,?)",
          [input.number, input.date, input.supplierId],
        );
        id = r.insertId;
        await c.execute(
          "INSERT INTO orden_compra_estado(orden_id) VALUES (?)",
          [id],
        );
      }
      for (const line of input.items)
        await c.execute(
          "INSERT INTO Orden_Compra_Detalle(Id_Producto,Id_Orden_Compra,Cantidad) VALUES (?,?,?)",
          [line.productId, id, line.quantity],
        );
      await this.audit(
        c,
        actor,
        identity.operation === "edit" ? "editar" : "crear",
        id!,
        identity,
      );
      return { id: id! };
    });
  }
  async cancel(
    actor: string,
    id: number,
    input: ReturnType<typeof cancelInput>,
  ) {
    return this.transaction(actor, async (c) => {
      const identity = { operation: "cancel", id, ...input };
      const previous = await this.replay(c, actor, identity);
      if (previous) return previous;
      const order = await this.lockOrder(c, id);
      const [r] = await c.execute<RowDataPacket[]>(
        "SELECT Id FROM Recepcion_Compra WHERE Id_Orden_Compra=? LIMIT 1",
        [id],
      );
      if (r.length || order.anulada || order.version !== input.version)
        throw new ConflictException(
          "Solo se puede anular una orden vigente sin recepciones.",
        );
      await c.execute(
        "UPDATE orden_compra_estado SET anulada=1,motivo=?,usuario_anulacion=?,fecha_anulacion=NOW(3),version=version+1 WHERE orden_id=?",
        [input.reason, actor, id],
      );
      await this.audit(c, actor, "anular", id, identity);
      return { id };
    });
  }
  private async checkInvoice(
    c: PoolConnection,
    invoiceId: number | null,
    supplierId: number,
  ) {
    if (invoiceId === null) return;
    const [r] = await c.execute<RowDataPacket[]>(
      "SELECT Id FROM Factura WHERE Id=? AND Id_Proveedor=?",
      [invoiceId, supplierId],
    );
    if (!r.length)
      throw new ConflictException(
        "La factura no pertenece al proveedor de esta orden.",
      );
  }
  async receive(actor: string, id: number, input: ReceiptInput) {
    return this.transaction(actor, async (c) => {
      const identity = { operation: "receive", orderId: id, ...input };
      const previous = await this.replay(c, actor, identity);
      if (previous) return previous;
      const tracked = await stockControl(c);
      const [probe] = await c.execute<RowDataPacket[]>(
        "SELECT Id_Proveedor FROM Orden_Compra WHERE Id=?",
        [id],
      );
      if (!probe.length)
        throw new NotFoundException("No se encontró la orden.");
      await this.activeSupplier(c, probe[0].Id_Proveedor);
      const order = await this.lockOrder(c, id);
      if (order.Id_Proveedor !== probe[0].Id_Proveedor)
        throw new ConflictException(
          "El proveedor del pedido cambió; volvé a consultarlo.",
        );
      if (order.anulada) throw new ConflictException("La orden está anulada.");
      // El bloqueo de la orden serializa ediciones y recepciones de todos los usuarios.
      const [supplier] = await c.execute<RowDataPacket[]>(
        "SELECT activo FROM proveedor_estado WHERE proveedor_id=?",
        [order.Id_Proveedor],
      );
      if (!supplier[0]?.activo)
        throw new ConflictException("El proveedor está dado de baja.");
      if (!this.config.locals.includes(input.local))
        throw new ConflictException("Local no habilitado.");
      if (
        order.Fecha_Pedido &&
        input.date <
          String(
            order.Fecha_Pedido instanceof Date
              ? order.Fecha_Pedido.toISOString().slice(0, 10)
              : order.Fecha_Pedido,
          )
      )
        throw new ConflictException(
          "La recepción no puede ser anterior al pedido.",
        );
      await this.checkInvoice(c, input.invoiceId, order.Id_Proveedor);
      const detail = await this.get(id, c);
      const products = input.items
        .map((line) => {
          const d = detail.items.find((d) => Number(d.id) === line.detailId);
          if (!d || line.quantity > Number(d.pending))
            throw new ConflictException(
              "La cantidad recibida supera lo pendiente o la línea no pertenece a la orden.",
            );
          return { ...line, productId: Number(d.productId) };
        })
        .sort((a, b) => a.productId - b.productId);
      for (const line of products) await this.product(c, line.productId);
      const [receipt] = await c.execute<ResultSetHeader>(
        "INSERT INTO Recepcion_Compra(Id_Orden_Compra,Local,Fecha,Comprobante,Observacion,Id_Factura,Id_Usuario,Controla_Stock,Creada_En) VALUES (?,?,?,?,?,?,?,?,NOW(3))",
        [
          id,
          input.local,
          input.date,
          input.reference,
          input.note,
          input.invoiceId,
          actor,
          tracked ? 1 : 0,
        ],
      );
      for (const line of products) {
        await c.execute(
          "INSERT INTO Recepcion_Compra_Detalle(Id_Recepcion,Id_Orden_Compra,Id_Orden_Detalle,Cantidad) VALUES (?,?,?,?)",
          [receipt.insertId, id, line.detailId, line.quantity],
        );
        if (tracked) {
          await c.execute(
            "INSERT INTO Stock_Producto(Id_Producto,Stock,Stock_Minimo,Local) VALUES (?,0,0,?) ON DUPLICATE KEY UPDATE Id=Id",
            [line.productId, input.local],
          );
          const [s] = await c.execute<RowDataPacket[]>(
            "SELECT Id,Stock FROM Stock_Producto WHERE Id_Producto=? AND Local=? FOR UPDATE",
            [line.productId, input.local],
          );
          const old = Number(s[0].Stock),
            next = old + line.quantity;
          if (next > 2147483647)
            throw new ConflictException(
              "La recepción supera el rango de stock.",
            );
          await c.execute("UPDATE Stock_Producto SET Stock=? WHERE Id=?", [
            next,
            s[0].Id,
          ]);
          const p = detail.items.find(
            (d) => Number(d.productId) === line.productId,
          )!;
          await writeAudit(
            c,
            actor,
            "stock",
            "ingreso",
            s[0].Id,
            { stock: old },
            {
              productId: line.productId,
              code: p.code,
              name: p.name,
              local: input.local,
              quantity: line.quantity,
              stock: next,
              reason: `Recepción ${receipt.insertId} de orden ${order.Numero}`,
              requestId: input.requestId,
            },
          );
        }
      }
      await c.execute(
        "UPDATE orden_compra_estado SET version=version+1 WHERE orden_id=?",
        [id],
      );
      await this.audit(c, actor, "ingreso", receipt.insertId, identity, {
        orderId: id,
        stockTracked: tracked,
      });
      return { id: receipt.insertId };
    });
  }
  async receipts(q: ReturnType<typeof purchaseQuery>) {
    const where: string[] = [],
      params: (string | number)[] = [];
    if (q.search) {
      where.push(
        "(LOCATE(?,p.Razon_Social)>0 OR LOCATE(?,r.Comprobante)>0 OR LOCATE(?,CAST(o.Numero AS CHAR))>0)",
      );
      params.push(q.search, q.search, q.search);
    }
    if (q.from) {
      where.push("r.Fecha>=?");
      params.push(q.from);
    }
    if (q.to) {
      where.push("r.Fecha<=?");
      params.push(q.to);
    }
    const sql = RECEIPT + (where.length ? " WHERE " + where.join(" AND ") : "");
    const [items] = await this.db.pool.query<RowDataPacket[]>(
      sql + " ORDER BY r.Id DESC LIMIT ? OFFSET ?",
      [...params, q.pageSize, (q.page - 1) * q.pageSize],
    );
    const [n] = await this.db.pool.query<RowDataPacket[]>(
      "SELECT COUNT(*) AS total FROM (" + sql + ") counted",
      params,
    );
    return {
      items,
      total: Number(n[0].total),
      page: q.page,
      pageSize: q.pageSize,
    };
  }
  async receipt(id: number) {
    const [r] = await this.db.pool.execute<RowDataPacket[]>(
      RECEIPT + " WHERE r.Id=?",
      [id],
    );
    if (!r.length) throw new NotFoundException("No se encontró la recepción.");
    const [items] = await this.db.pool.execute<RowDataPacket[]>(
      "SELECT rd.Cantidad AS quantity,p.Código AS code,p.Nombre AS name FROM Recepcion_Compra_Detalle rd JOIN Orden_Compra_Detalle d ON d.Id=rd.Id_Orden_Detalle JOIN Produto p ON p.Id=d.Id_Producto WHERE rd.Id_Recepcion=? ORDER BY rd.Id",
      [id],
    );
    return { ...r[0], items };
  }
  async link(
    actor: string,
    id: number,
    input: ReturnType<typeof invoiceInput>,
  ) {
    return this.transaction(actor, async (c) => {
      const identity = { operation: "link", id, ...input };
      const previous = await this.replay(c, actor, identity);
      if (previous) return previous;
      const [rows] = await c.execute<RowDataPacket[]>(
        "SELECT o.Id_Proveedor,r.Id_Factura FROM Recepcion_Compra r JOIN Orden_Compra o ON o.Id=r.Id_Orden_Compra WHERE r.Id=? FOR UPDATE",
        [id],
      );
      if (!rows.length)
        throw new NotFoundException("No se encontró la recepción.");
      if (rows[0].Id_Factura !== null)
        throw new ConflictException(
          "La recepción ya tiene una factura vinculada.",
        );
      await this.checkInvoice(c, input.invoiceId, rows[0].Id_Proveedor);
      await c.execute("UPDATE Recepcion_Compra SET Id_Factura=? WHERE Id=?", [
        input.invoiceId,
        id,
      ]);
      await this.audit(c, actor, "editar", id, identity);
      return { id };
    });
  }
}

export { ORDER as PURCHASE_REPORT_SQL };
