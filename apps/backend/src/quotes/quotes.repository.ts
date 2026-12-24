// #==========# COTIZACIÓN EXACTA CON COPIA DE PRECIOS Y DESTINATARIO #==========#
import {
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type {
  PoolConnection,
  RowDataPacket,
  ResultSetHeader,
} from "mysql2/promise";
import { DatabaseService } from "../database/database.service.js";
import { ClientsRepository } from "../clients/clients.repository.js";
import { ProductsConfig } from "../products/products.config.js";
import { writeAudit } from "../audit/audit.writer.js";
import { cents, amountString } from "../clients/clients.validation.js";
import { lineAmounts } from "../sales/commerce.validation.js";
import { supplierToday } from "../suppliers/suppliers.validation.js";
import type {
  quoteInput,
  quoteCancel,
  quoteQuery,
} from "./quotes.validation.js";
const SELECT = `SELECT p.Id AS id,p.Numero AS number,DATE_FORMAT(p.Fecha,'%Y-%m-%d') AS date,p.Modalidad AS kind,p.Id_Cliente AS clientId,p.Destinatario AS recipientName,p.CUIT AS cuit,p.Direccion AS address,p.Local AS local,p.Id_Usuario AS actorId,DATE_FORMAT(p.Vigencia_Hasta,'%Y-%m-%d') AS validUntil,p.Observacion AS note,p.Monto_Total AS total,p.Descuento_Total AS totalDiscount,e.version,e.anulado AS cancelled,e.motivo AS cancelReason,CASE WHEN e.anulado=1 THEN 'cancelled' WHEN p.Vigencia_Hasta<? THEN 'expired' ELSE 'active' END AS state FROM Presupuesto p JOIN presupuesto_estado e ON e.presupuesto_id=p.Id`;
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
@Injectable()
export class QuotesRepository {
  constructor(
    private readonly db: DatabaseService,
    private readonly transactions: ClientsRepository,
    private readonly config: ProductsConfig,
  ) {}
  async list(q: ReturnType<typeof quoteQuery>) {
    const where: string[] = [],
      params: (string | number)[] = [supplierToday()];
    if (q.search) {
      where.push(
        "(LOCATE(?,p.Numero)>0 OR LOCATE(?,p.Destinatario)>0 OR LOCATE(?,p.CUIT)>0)",
      );
      params.push(q.search, q.search, q.search);
    }
    if (q.kind !== "all") {
      where.push("p.Modalidad=?");
      params.push(q.kind);
    }
    if (q.from) {
      where.push("p.Fecha>=?");
      params.push(q.from);
    }
    if (q.to) {
      where.push("p.Fecha<=?");
      params.push(q.to);
    }
    const sql =
      "SELECT * FROM (" +
      SELECT +
      (where.length ? " WHERE " + where.join(" AND ") : "") +
      ") quotes" +
      (q.state !== "all" ? " WHERE state=?" : "");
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
      items,
      total: Number(n[0].total),
      page: q.page,
      pageSize: q.pageSize,
    };
  }
  async get(
    id: number,
    c?: PoolConnection,
  ): Promise<RowDataPacket & { items: RowDataPacket[] }> {
    const db = c ?? this.db.pool;
    const [r] = await db.execute<RowDataPacket[]>(SELECT + " WHERE p.Id=?", [
      supplierToday(),
      id,
    ]);
    if (!r.length)
      throw new NotFoundException("No se encontró el presupuesto.");
    const [items] = await db.execute<RowDataPacket[]>(
      "SELECT d.Id AS id,d.Id_Producto AS productId,d.Codigo AS code,d.Descripcion AS name,d.Cantidad AS quantity,d.Precio_Unitario AS unitPrice,d.Descuento AS discount,d.Importe_Descuento AS totalDiscount,d.Importe AS total,p.Precio_Minorista AS currentRetailPrice,p.Precio_Mayorista AS currentWholesalePrice,p.Id_Marca AS brandId FROM Presupuesto_Detalle d JOIN Produto p ON p.Id=d.Id_Producto WHERE d.Id_Presupuesto=? ORDER BY d.Id",
      [id],
    );
    return { ...r[0], items };
  }
  private async replay(
    c: PoolConnection,
    actor: string,
    input: Record<string, unknown>,
  ) {
    const [rows] = await c.execute<RowDataPacket[]>(
      "SELECT detalle FROM auditoria_eventos WHERE actor_id=? AND modulo='presupuestos' AND JSON_UNQUOTE(JSON_EXTRACT(detalle,'$.after.requestId'))=? LIMIT 1",
      [actor, String(input.requestId)],
    );
    if (!rows.length) return null;
    const data =
      typeof rows[0].detalle === "string"
        ? JSON.parse(rows[0].detalle)
        : rows[0].detalle;
    if (
      JSON.stringify(canonical(data.after.input)) !==
      JSON.stringify(canonical(input))
    )
      throw new ConflictException(
        "Ese identificador ya corresponde a otra operación.",
      );
    return { id: Number(data.after.id), replayed: true };
  }
  async save(actor: string, input: ReturnType<typeof quoteInput>, id?: number) {
    return this.transactions.transaction(actor, async (c) => {
      const identity = {
        operation: id ? "edit" : "create",
        id: id ?? null,
        ...input,
      };
      const replay = await this.replay(c, actor, identity);
      if (replay) return replay;
      let before: Awaited<ReturnType<QuotesRepository["get"]>> | undefined;
      if (id) {
        const [locked] = await c.execute<RowDataPacket[]>(
          "SELECT p.Id,e.version,e.anulado FROM Presupuesto p JOIN presupuesto_estado e ON e.presupuesto_id=p.Id WHERE p.Id=? FOR UPDATE",
          [id],
        );
        if (!locked.length)
          throw new NotFoundException("No se encontró el presupuesto.");
        if (locked[0].anulado || locked[0].version !== input.version)
          throw new ConflictException(
            "El presupuesto cambió o está anulado. Volvé a consultarlo.",
          );
        before = await this.get(id, c);
      }
      if (!this.config.locals.includes(input.local))
        throw new ConflictException("Local no habilitado.");
      let recipientName = input.recipientName,
        address = input.address,
        cuit = input.cuit;
      if (input.clientId !== null) {
        const [clients] = await c.execute<RowDataPacket[]>(
          "SELECT Nombre AS name,`Dirección` AS address,CAST(CUIT AS CHAR) AS cuit,Estado AS active FROM Cliente WHERE id=? FOR UPDATE",
          [input.clientId],
        );
        if (!clients[0]?.active)
          throw new ConflictException("Seleccioná un cliente activo.");
        const keep = before && before.clientId === input.clientId;
        recipientName = String(keep ? before!.recipientName : clients[0].name);
        address = String(keep ? before!.address : clients[0].address);
        cuit = keep ? before!.cuit : clients[0].cuit;
      }
      let total = 0n,
        totalDiscount = 0n;
      const items: Record<string, any>[] = [];
      for (const line of input.items) {
        const [products] = await c.execute<RowDataPacket[]>(
          "SELECT p.Id,p.Código AS code,p.Nombre AS name,p.Precio_Minorista AS retail,p.Precio_Mayorista AS wholesale,e.activo FROM Produto p JOIN producto_estado e ON e.producto_id=p.Id WHERE p.Id=? FOR UPDATE",
          [line.productId],
        );
        const p = products[0];
        if (!p?.activo)
          throw new ConflictException("Uno de los productos no está activo.");
        const previous = before?.items.find(
          (r) => Number(r.productId) === line.productId,
        );
        const keep = previous && before!.kind === input.kind;
        const unitPrice = keep ? String(previous.unitPrice) : p[input.kind];
        if (
          unitPrice === null ||
          unitPrice === undefined ||
          cents(String(unitPrice)) <= 0n
        )
          throw new ConflictException(
            "El producto no tiene un precio válido para esta modalidad.",
          );
        const amounts = lineAmounts(
          String(unitPrice),
          line.quantity,
          line.discount,
        );
        total += cents(amounts.total);
        totalDiscount += cents(amounts.totalDiscount);
        if (
          total > 9999999999999999999999n ||
          totalDiscount > 9999999999999999999999n
        )
          throw new ConflictException(
            "El presupuesto supera el rango DECIMAL.",
          );
        items.push({
          ...line,
          code: keep ? previous.code : p.code,
          name: keep ? previous.name : p.name,
          unitPrice: String(unitPrice),
          ...amounts,
        });
      }
      const header = [
        input.date,
        input.kind,
        input.clientId,
        recipientName,
        cuit,
        address,
        input.local,
        input.validUntil,
        input.note,
        amountString(total),
        amountString(totalDiscount),
      ];
      if (id) {
        await c.execute(
          "UPDATE Presupuesto SET Fecha=?,Modalidad=?,Id_Cliente=?,Destinatario=?,CUIT=?,Direccion=?,Local=?,Vigencia_Hasta=?,Observacion=?,Monto_Total=?,Descuento_Total=?,Actualizado_En=NOW(3) WHERE Id=?",
          [...header, id],
        );
        await c.execute(
          "DELETE FROM Presupuesto_Detalle WHERE Id_Presupuesto=?",
          [id],
        );
        await c.execute(
          "UPDATE presupuesto_estado SET version=version+1 WHERE presupuesto_id=?",
          [id],
        );
      } else {
        const [r] = await c.execute<ResultSetHeader>(
          "INSERT INTO Presupuesto(Numero,Fecha,Modalidad,Id_Cliente,Destinatario,CUIT,Direccion,Local,Vigencia_Hasta,Observacion,Monto_Total,Descuento_Total,Id_Usuario,Creado_En,Actualizado_En) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,NOW(3),NOW(3))",
          [input.requestId, ...header, actor],
        );
        id = r.insertId;
        await c.execute("UPDATE Presupuesto SET Numero=? WHERE Id=?", [
          `PRE-${String(id).padStart(10, "0")}`,
          id,
        ]);
        await c.execute(
          "INSERT INTO presupuesto_estado(presupuesto_id) VALUES (?)",
          [id],
        );
      }
      for (const line of items)
        await c.execute(
          "INSERT INTO Presupuesto_Detalle(Id_Presupuesto,Id_Producto,Codigo,Descripcion,Cantidad,Precio_Unitario,Descuento,Importe_Descuento,Importe) VALUES (?,?,?,?,?,?,?,?,?)",
          [
            id,
            line.productId,
            line.code,
            line.name,
            line.quantity,
            line.unitPrice,
            line.discount,
            line.totalDiscount,
            line.total,
          ],
        );
      const result = await this.get(id!, c);
      await writeAudit(
        c,
        actor,
        "presupuestos",
        before ? "editar" : "crear",
        id!,
        before ? { ...before } : undefined,
        { ...result, input: identity, requestId: input.requestId },
      );
      return { id: id! };
    });
  }
  async cancel(
    actor: string,
    id: number,
    input: ReturnType<typeof quoteCancel>,
  ) {
    return this.transactions.transaction(actor, async (c) => {
      const identity = { operation: "cancel", id, ...input };
      const replay = await this.replay(c, actor, identity);
      if (replay) return replay;
      const [r] = await c.execute<RowDataPacket[]>(
        "SELECT version,anulado FROM presupuesto_estado WHERE presupuesto_id=? FOR UPDATE",
        [id],
      );
      if (!r.length)
        throw new NotFoundException("No se encontró el presupuesto.");
      if (r[0].anulado || r[0].version !== input.version)
        throw new ConflictException("El presupuesto cambió o ya está anulado.");
      const before = await this.get(id, c);
      await c.execute(
        "UPDATE presupuesto_estado SET anulado=1,motivo=?,usuario_anulacion=?,fecha_anulacion=NOW(3),version=version+1 WHERE presupuesto_id=?",
        [input.reason, actor, id],
      );
      await writeAudit(c, actor, "presupuestos", "anular", id, before, {
        ...(await this.get(id, c)),
        input: identity,
        requestId: input.requestId,
      });
      return { id };
    });
  }
}
