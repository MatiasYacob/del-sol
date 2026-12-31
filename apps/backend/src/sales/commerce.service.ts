import {
  stockControl,
  saleTracked,
  rememberStock,
} from "../settings/stock-policy.js";
// #==========# MINORISTAS, DEVOLUCIONES Y CAJA SOBRE EL MODELO APROBADO #==========#
import {
  Injectable,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  BadRequestException,
} from "@nestjs/common";
import type {
  PoolConnection,
  ResultSetHeader,
  RowDataPacket,
} from "mysql2/promise";
import { DatabaseService } from "../database/database.service.js";
import { ClientsRepository } from "../clients/clients.repository.js";
import { ProductsConfig } from "../products/products.config.js";
import {
  BALANCE_ROLES,
  cents,
  amountString,
} from "../clients/clients.validation.js";
import { objectBody, idValue } from "../administration/validation.js";
import { writeAudit } from "../audit/audit.writer.js";
import {
  retailInput,
  returnInput,
  assertTotal,
  lineAmounts,
  uuid,
  monetary,
  optionalText,
  businessQuery,
  businessWhere,
} from "./commerce.validation.js";
import { retailRemittanceNumber } from "./retail-remittance.js";
import {
  retailState,
  retailCorrectionJoin,
  retailActive,
} from "./retail-state.js";
import {
  lockTill,
  postCash,
  cashSummary,
  dbDate,
  signed,
} from "./cash.core.js";

const parse = (v: any) => (typeof v === "string" ? JSON.parse(v) : v);
const iso = (v: any) => (v === null ? null : new Date(v).toISOString());
const MAX = 9999999999999999999999n;
const integerMoney = (v: string) =>
  v.startsWith("-") ? -cents(v.slice(1)) : cents(v);

@Injectable()
export class CommerceService {
  constructor(
    private readonly db: DatabaseService,
    private readonly clients: ClientsRepository,
    private readonly config: ProductsConfig,
  ) {}
  private local(local: number) {
    if (!this.config.locals.includes(local))
      throw new BadRequestException("Local no habilitado.");
  }

  async options() {
    const [users] = await this.db.pool.query<RowDataPacket[]>(
      "SELECT Id AS id,Nombre AS name FROM Usuario ORDER BY Nombre,Id",
    );
    return { locals: this.config.locals, users };
  }
  // #==========# APERTURA, CONSULTA Y CIERRE INMUTABLE #==========#
  openTill(actor: string, body: unknown) {
    const q = objectBody(body, ["local", "fund", "note", "requestId"]);
    const local = idValue(q.local),
      fund = monetary(q.fund, true),
      note = optionalText(q.note, "Observación", 200),
      requestId = uuid(q.requestId);
    this.local(local);
    return this.clients.transaction(actor, async (c) => {
      const [old] = await c.execute<RowDataPacket[]>(
        "SELECT * FROM Caja_Turno WHERE Id_Usuario=? AND Request_Id=?",
        [actor, requestId],
      );
      if (old.length) {
        if (
          Number(old[0].Local) !== local ||
          old[0].Fondo_Inicial !== fund ||
          old[0].Observacion !== note
        )
          throw new ConflictException(
            "El identificador ya se usó con otra apertura.",
          );
        return { id: old[0].Id, replayed: true };
      }
      const [existing] = await c.execute<RowDataPacket[]>(
        "SELECT Id FROM Caja_Turno WHERE Id_Usuario=? AND Local=? AND Fecha_Cierre IS NULL FOR UPDATE",
        [actor, local],
      );
      if (existing.length)
        throw new ConflictException("Ya tenés una caja abierta en ese local.");
      const [row] = await c.execute<ResultSetHeader>(
        "INSERT INTO Caja_Turno(Local,Id_Usuario,Fecha_Apertura,Fondo_Inicial,Observacion,Request_Id) VALUES (?,?,?,?,?,?)",
        [local, actor, dbDate(), fund, note, requestId],
      );
      await writeAudit(c, actor, "caja", "crear", row.insertId, undefined, {
        local,
        fund,
        note,
        requestId,
        operation: "apertura",
      });
      return { id: row.insertId };
    });
  }
  async tills(actor: string, roles: string[], input: Record<string, unknown>) {
    const q = businessQuery(input),
      { conditions, params } = businessWhere(q, "t", "Fecha_Apertura");
    if (!BALANCE_ROLES.some((r) => roles.includes(r))) {
      conditions.push("t.Id_Usuario=?");
      params.push(actor);
    }
    if (q.state === "open") conditions.push("t.Fecha_Cierre IS NULL");
    if (q.state === "closed") conditions.push("t.Fecha_Cierre IS NOT NULL");
    if (q.search) {
      conditions.push("LOCATE(?,u.Nombre)>0");
      params.push(q.search);
    }
    const from = " FROM Caja_Turno t JOIN Usuario u ON u.Id=t.Id_Usuario",
      where = conditions.length ? " WHERE " + conditions.join(" AND ") : "";
    const [rows] = await this.db.pool.query<RowDataPacket[]>(
      "SELECT t.*,u.Nombre AS username" +
        from +
        where +
        " ORDER BY t.Id DESC LIMIT ? OFFSET ?",
      [...params, q.pageSize, (q.page - 1) * q.pageSize],
    );
    const [count] = await this.db.pool.query<RowDataPacket[]>(
      "SELECT COUNT(*) AS total" + from + where,
      params,
    );
    return {
      items: rows.map((r) => ({
        id: r.Id,
        local: r.Local,
        userId: String(r.Id_Usuario),
        username: r.username,
        openedAt: iso(r.Fecha_Apertura),
        closedAt: iso(r.Fecha_Cierre),
        fund: r.Fondo_Inicial,
        declared: r.Efectivo_Declarado,
        difference: r.Diferencia,
        note: r.Observacion,
      })),
      total: Number(count[0].total),
      page: q.page,
      pageSize: q.pageSize,
    };
  }
  async till(
    actor: string,
    roles: string[],
    key: string,
    input: Record<string, unknown> = {},
  ) {
    const id = idValue(key),
      q = businessQuery(input),
      c = await this.db.pool.getConnection();
    try {
      const [rows] = await c.execute<RowDataPacket[]>(
        "SELECT * FROM Caja_Turno WHERE Id=?",
        [id],
      );
      const row = rows[0];
      if (!row) throw new NotFoundException("Caja no encontrada.");
      if (
        String(row.Id_Usuario) !== actor &&
        !BALANCE_ROLES.some((r) => roles.includes(r))
      )
        throw new ForbiddenException("No podés consultar esa caja.");
      const summary = row.Resumen_Cierre
        ? parse(row.Resumen_Cierre)
        : await cashSummary(c, row);
      const [items] = await c.query<RowDataPacket[]>(
        "SELECT Id AS id,Tipo AS type,Medio_Pago AS method,Monto AS amount,Fecha AS date,Motivo AS reason,Id_Pago_Cte AS paymentId,Id_Cobro_Minorista AS collectionId,Id_Reintegro AS refundId FROM Movimiento_Caja WHERE Id_Caja_Turno=? ORDER BY Id DESC LIMIT ? OFFSET ?",
        [id, q.pageSize, (q.page - 1) * q.pageSize],
      );
      const [count] = await c.execute<RowDataPacket[]>(
        "SELECT COUNT(*) AS total FROM Movimiento_Caja WHERE Id_Caja_Turno=?",
        [id],
      );
      return {
        id,
        local: row.Local,
        userId: String(row.Id_Usuario),
        openedAt: iso(row.Fecha_Apertura),
        closedAt: iso(row.Fecha_Cierre),
        fund: row.Fondo_Inicial,
        declared: row.Efectivo_Declarado,
        difference: row.Diferencia,
        summary,
        movements: {
          items: items.map((r) => ({ ...r, occurredAt: iso(r.date) })),
          total: Number(count[0].total),
          page: q.page,
          pageSize: q.pageSize,
        },
      };
    } finally {
      c.release();
    }
  }
  closeTill(actor: string, key: string, body: unknown) {
    const id = idValue(key),
      q = objectBody(body, ["declared", "note", "requestId"]),
      declared = monetary(q.declared, true),
      note = optionalText(q.note, "Observación", 200),
      requestId = uuid(q.requestId);
    return this.clients.transaction(actor, async (c) => {
      const [rows] = await c.execute<RowDataPacket[]>(
        "SELECT * FROM Caja_Turno WHERE Id=? AND Id_Usuario=? FOR UPDATE",
        [id, actor],
      );
      const till = rows[0];
      if (!till) throw new NotFoundException("Caja propia no encontrada.");
      if (till.Fecha_Cierre) {
        const old = parse(till.Resumen_Cierre);
        if (
          old.requestId === requestId &&
          old.declared === declared &&
          old.note === note
        )
          return { ...old, replayed: true };
        throw new ConflictException("La caja ya está cerrada.");
      }
      const summary = await cashSummary(c, till),
        difference = signed(
          cents(declared) - integerMoney(summary.expectedCash),
        );
      const result = { ...summary, declared, difference, note, requestId };
      await c.execute(
        "UPDATE Caja_Turno SET Fecha_Cierre=?,Efectivo_Declarado=?,Diferencia=?,Resumen_Cierre=? WHERE Id=?",
        [dbDate(), declared, difference, JSON.stringify(result), id],
      );
      await writeAudit(
        c,
        actor,
        "caja",
        "cerrar",
        id,
        { local: till.Local, fund: till.Fondo_Inicial },
        { ...result, local: till.Local, operation: "cierre" },
      );
      return result;
    });
  }

  // #==========# VENTA MINORISTA + COBRO + STOCK + CAJA #==========#
  createRetail(actor: string, body: unknown) {
    const input = retailInput(body);
    this.local(input.local);
    return this.clients.transaction(actor, async (c) => {
      const [old] = await c.execute<RowDataPacket[]>(
        "SELECT Id,Solicitud FROM Venta_Minorista WHERE Id_Usuario=? AND Request_Id=?",
        [actor, input.requestId],
      );
      if (old.length) {
        if (
          JSON.stringify(retailInput(parse(old[0].Solicitud))) !==
          JSON.stringify(input)
        )
          throw new ConflictException(
            "El identificador ya se usó para otra venta.",
          );
        return {
          id: old[0].Id,
          remittanceNumber: retailRemittanceNumber(Number(old[0].Id)),
          replayed: true,
        };
      }
      const stockControlled = await stockControl(c);
      if (input.clientId !== null) {
        const client = await this.clients.get(input.clientId, c, true);
        if (!client.active)
          throw new ConflictException("El cliente está dado de baja.");
      }
      const till = await lockTill(c, actor, input.tillId, input.local),
        lines = [];
      let total = 0n,
        totalDiscount = 0n;
      for (const item of input.items) {
        const [products] = await c.execute<RowDataPacket[]>(
          "SELECT p.Id,p.`Código` AS code,p.Nombre AS name,p.Precio_Minorista AS price,e.activo FROM Produto p JOIN producto_estado e ON e.producto_id=p.Id WHERE p.Id=? FOR UPDATE",
          [item.productId],
        );
        const p = products[0];
        if (!p || !p.activo || p.price === null || cents(p.price) <= 0n)
          throw new ConflictException(
            "Producto inactivo o sin precio minorista positivo.",
          );
        const [stocks] = await c.execute<RowDataPacket[]>(
          "SELECT Id,Stock,Stock_Minimo FROM Stock_Producto WHERE Id_Producto=? AND Local=? FOR UPDATE",
          [item.productId, input.local],
        );
        const stock = stocks[0];
        if (stockControlled && (!stock || Number(stock.Stock) < item.quantity))
          throw new ConflictException(`Stock insuficiente de ${p.name}.`);
        const amounts = lineAmounts(p.price, item.quantity, item.discount);
        total += cents(amounts.total);
        totalDiscount += cents(amounts.totalDiscount);
        lines.push({
          ...item,
          ...amounts,
          name: p.name,
          code: p.code,
          unitPrice: p.price,
          stock,
        });
      }
      if (total > MAX || totalDiscount > MAX)
        throw new ConflictException(
          "El total supera la capacidad del sistema.",
        );
      assertTotal(input.payments, amountString(total));
      const [sale] = await c.execute<ResultSetHeader>(
        "INSERT INTO Venta_Minorista(Id_Cliente,Id_Usuario,Local,Fecha,Monto_Total,Descuento_Total,Observacion,Request_Id,Solicitud) VALUES (?,?,?,?,?,?,?,?,?)",
        [
          input.clientId,
          actor,
          input.local,
          dbDate(),
          amountString(total),
          amountString(totalDiscount),
          input.note,
          input.requestId,
          JSON.stringify(input),
        ],
      );
      for (const line of lines) {
        await c.execute(
          "INSERT INTO Detalle_Venta_Minorista(Id_Venta_Minorista,Id_Producto,Cantidad,Precio_Unitario,Descuento,Total_Descuento,Subtotal,Producto_Nombre,Producto_Codigo) VALUES (?,?,?,?,?,?,?,?,?)",
          [
            sale.insertId,
            line.productId,
            line.quantity,
            line.unitPrice,
            line.discount,
            line.totalDiscount,
            line.total,
            line.name,
            line.code,
          ],
        );
        if (stockControlled) {
          await c.execute(
            "UPDATE Stock_Producto SET Stock=Stock-? WHERE Id=?",
            [line.quantity, line.stock.Id],
          );
          const before = {
            productId: line.productId,
            code: line.code,
            name: line.name,
            local: input.local,
            stock: Number(line.stock.Stock),
            minimum: line.stock.Stock_Minimo,
          };
          await writeAudit(c, actor, "stock", "egreso", line.stock.Id, before, {
            ...before,
            stock: before.stock - line.quantity,
            quantity: line.quantity,
            reason: `Venta minorista ${sale.insertId}`,
            requestId: input.requestId,
          });
        }
      }
      await rememberStock(c, "retail", sale.insertId, stockControlled);
      for (const payment of input.payments) {
        const [p] = await c.execute<ResultSetHeader>(
          "INSERT INTO Cobro_Minorista(Id_Venta_Minorista,Id_Usuario,Fecha,Monto,Medio_Pago,Referencia) VALUES (?,?,?,?,?,?)",
          [
            sale.insertId,
            actor,
            dbDate(),
            payment.amount,
            payment.method,
            payment.reference,
          ],
        );
        await postCash(
          c,
          actor,
          till.Id,
          { collection: p.insertId },
          payment.amount,
          payment.method,
          "ingreso",
          `minorista:${p.insertId}`,
          `Cobro de venta minorista ${sale.insertId}`,
        );
      }
      const result = {
        stockControlled,
        id: sale.insertId,
        remittanceNumber: retailRemittanceNumber(sale.insertId),
        amount: amountString(total),
        discount: amountString(totalDiscount),
        local: input.local,
        clientId: input.clientId,
        items: lines.map(({ stock, ...line }) => line),
        payments: input.payments,
        requestId: input.requestId,
        operation: "venta_minorista",
      };
      await writeAudit(
        c,
        actor,
        "ventas_minoristas",
        "crear",
        sale.insertId,
        undefined,
        result,
      );
      return result;
    });
  }
  async retailList(input: Record<string, unknown>) {
    const q = businessQuery(input),
      { conditions, params } = businessWhere(q, "v");
    if (q.search) {
      conditions.push(
        "(LOCATE(?,COALESCE(c.Nombre,'Consumidor final'))>0 OR LOCATE(?,CAST(v.Id AS CHAR))>0 OR LOCATE(?,CONCAT('MIN-',LPAD(v.Id,GREATEST(8,LENGTH(v.Id)),'0')))>0)",
      );
      params.push(q.search, q.search, q.search);
    }
    const from =
        " FROM Venta_Minorista v LEFT JOIN Cliente c ON c.id=v.Id_Cliente JOIN Usuario u ON u.Id=v.Id_Usuario" +
        retailCorrectionJoin,
      where = conditions.length ? " WHERE " + conditions.join(" AND ") : "";
    const [rows] = await this.db.pool.query<RowDataPacket[]>(
      "SELECT COALESCE(rc.version,0) AS version,IF(rc.estado='anulada',1,0) AS cancelled,v.Id AS id,v.Fecha AS date,v.Local AS local,v.Monto_Total AS amount,v.Descuento_Total AS discount,COALESCE(c.Nombre,'Consumidor final') AS clientName,u.Nombre AS username,(SELECT COALESCE(SUM(n.Monto_Total),0) FROM Nota_Credito n WHERE n.Id_Venta_Minorista=v.Id) AS returnedAmount" +
        from +
        where +
        " ORDER BY v.Id DESC LIMIT ? OFFSET ?",
      [...params, q.pageSize, (q.page - 1) * q.pageSize],
    );
    const [count] = await this.db.pool.query<RowDataPacket[]>(
      `SELECT COUNT(*) AS total,CAST(COALESCE(SUM(IF(${retailActive},v.Monto_Total,0)),0) AS CHAR) AS sales,CAST(COALESCE(SUM(IF(${retailActive},v.Descuento_Total,0)),0) AS CHAR) AS discounts` +
        from +
        where,
      params,
    );
    const [returned] = await this.db.pool.query<RowDataPacket[]>(
      "SELECT CAST(COALESCE(SUM((SELECT COALESCE(SUM(n.Monto_Total),0) FROM Nota_Credito n WHERE n.Id_Venta_Minorista=v.Id)),0) AS CHAR) AS amount" +
        from +
        where,
      params,
    );
    return {
      items: rows.map((r) => ({
        ...r,
        remittanceNumber: retailRemittanceNumber(Number(r.id)),
        occurredAt: iso(r.date),
      })),
      total: Number(count[0].total),
      summary: {
        sales: count[0].sales,
        discounts: count[0].discounts,
        returned: returned[0].amount,
        net: amountString(cents(count[0].sales) - cents(returned[0].amount)),
      },
      page: q.page,
      pageSize: q.pageSize,
    };
  }

  // #==========# DOCUMENTOS CON PRECIOS HISTÓRICOS Y DEVOLUCIONES ACUMULADAS #==========#
  async document(
    kind: "retail" | "wholesale",
    id: number,
    c?: PoolConnection,
    readOnly = false,
  ): Promise<any> {
    // El documento público reúne cabecera, líneas y versión de una misma foto.
    if (kind === "retail" && !c) {
      const connection = await this.db.pool.getConnection();
      try {
        await connection.query(
          "SET TRANSACTION ISOLATION LEVEL REPEATABLE READ",
        );
        await connection.query(
          "START TRANSACTION WITH CONSISTENT SNAPSHOT, READ ONLY",
        );
        const result = await this.document(kind, id, connection, true);
        await connection.commit();
        return result;
      } catch (error) {
        await connection.rollback();
        throw error;
      } finally {
        connection.release();
      }
    }
    const db = c ?? this.db.pool;
    if (kind === "retail") {
      const [headers] = await db.execute<RowDataPacket[]>(
        "SELECT v.*,COALESCE(cl.Nombre,'Consumidor final') AS clientName,CAST(cl.CUIT AS CHAR) AS cuit,cl.`Dirección` AS address,u.Nombre AS username FROM Venta_Minorista v LEFT JOIN Cliente cl ON cl.id=v.Id_Cliente JOIN Usuario u ON u.Id=v.Id_Usuario WHERE v.Id=?",
        [id],
      );
      const h = headers[0];
      if (!h) throw new NotFoundException("Venta no encontrada.");
      const [items] = await db.execute<RowDataPacket[]>(
        "SELECT d.Id AS detailId,d.Id_Producto AS productId,d.Producto_Nombre AS name,d.Producto_Codigo AS code,d.Cantidad AS quantity,d.Precio_Unitario AS unitPrice,d.Descuento AS discount,d.Total_Descuento AS totalDiscount,d.Subtotal AS total,(SELECT COALESCE(SUM(n.Cantidad),0) FROM Detalle_Nota_Credito n WHERE n.Id_Detalle_Venta_Minorista=d.Id) AS returned FROM Detalle_Venta_Minorista d WHERE d.Id_Venta_Minorista=? ORDER BY d.Id" +
          (c && !readOnly ? " FOR UPDATE" : ""),
        [id],
      );
      return {
        id,
        kind,
        number: retailRemittanceNumber(id),
        documentType: "remito_minorista",
        clientId: h.Id_Cliente,
        clientName: h.clientName,
        cuit: h.cuit === null ? null : String(h.cuit),
        address: h.address ?? "",
        local: h.Local,
        date: iso(h.Fecha),
        amount: h.Monto_Total,
        discount: h.Descuento_Total,
        note: h.Observacion,
        username: h.username,
        ...(await retailState(db, id, Boolean(c) && !readOnly)),
        items,
      };
    }
    const [headers] = await db.execute<RowDataPacket[]>(
      "SELECT r.*,o.local,o.fecha_ms,o.resultado,k.anulado,k.datos,cl.Nombre AS clientName,CAST(cl.CUIT AS CHAR) AS cuit,cl.`Dirección` AS address,u.Nombre AS username FROM Remito r JOIN remito_operacion o ON o.remito_id=r.Id LEFT JOIN movimiento_correccion k ON k.remito_id=r.Id JOIN Cliente cl ON cl.id=r.Id_Cliente JOIN Usuario u ON u.Id=r.Id_Usuario WHERE r.Id=?",
      [id],
    );
    const h = headers[0];
    if (!h) throw new NotFoundException("Remito no encontrado.");
    const snapshot = parse(h.datos ?? h.resultado),
      byProduct = new Map<number, any>(
        snapshot.items.map((line: any) => [line.productId, line]),
      );
    const [details] = await db.execute<RowDataPacket[]>(
      "SELECT d.Id AS detailId,d.Id_Producto AS productId,d.Cantidad AS quantity,d.Descuento AS discount,d.Total_Descuento AS totalDiscount,(SELECT COALESCE(SUM(n.Cantidad),0) FROM Detalle_Nota_Credito n WHERE n.Id_Detalle_Remito=d.Id) AS returned FROM Detalle_Remito d WHERE d.Id_Remito=? ORDER BY d.Id",
      [id],
    );
    const allocation = c ?? (await this.db.pool.getConnection());
    let pendingAmount: string;
    try {
      pendingAmount = amountString(
        await this.clients.pendingSale(allocation, Number(h.Id_Cliente), id),
      );
    } finally {
      if (!c) allocation.release();
    }
    return {
      pendingAmount,
      id,
      kind,
      number: String(h.Numero),
      clientId: h.Id_Cliente,
      clientName: snapshot.clientName ?? h.clientName,
      cuit: snapshot.cuit ?? h.cuit,
      address: snapshot.address ?? h.address,
      local: h.local,
      date: new Date(Number(h.fecha_ms)).toISOString(),
      amount: h.Monto_Total,
      discount: h.Descuento_Total,
      note: h["Observación"],
      username: h.username,
      cancelled: Boolean(h.anulado),
      items: details.map((row) => ({
        ...byProduct.get(row.productId),
        ...row,
      })),
    };
  }

  // #==========# NOTA DE CRÉDITO + STOCK + REDUCCIÓN DE DEUDA O REINTEGRO #==========#
  createReturn(actor: string, body: unknown) {
    const input = returnInput(body);
    return this.clients.transaction(actor, async (c) => {
      const [old] = await c.execute<RowDataPacket[]>(
        "SELECT Id,Solicitud FROM Nota_Credito WHERE Id_Usuario=? AND Request_Id=?",
        [actor, input.requestId],
      );
      if (old.length) {
        if (
          JSON.stringify(returnInput(parse(old[0].Solicitud))) !==
          JSON.stringify(input)
        )
          throw new ConflictException(
            "El identificador ya se usó con otra devolución.",
          );
        return { id: old[0].Id, replayed: true };
      }
      const stockControlled = await stockControl(c);
      let client: any = null;
      if (input.kind === "wholesale") {
        const [h] = await c.execute<RowDataPacket[]>(
          "SELECT Id_Cliente FROM Remito WHERE Id=?",
          [input.saleId],
        );
        if (!h[0]) throw new NotFoundException("Remito no encontrado.");
        client = await this.clients.get(h[0].Id_Cliente, c, true);
      }
      const table = input.kind === "wholesale" ? "Remito" : "Venta_Minorista";
      const [locked] = await c.execute<RowDataPacket[]>(
        `SELECT Id FROM ${table} WHERE Id=? FOR UPDATE`,
        [input.saleId],
      );
      if (!locked.length) throw new NotFoundException("Venta no encontrada.");
      const document = await this.document(input.kind, input.saleId, c);
      const tracked = await saleTracked(c, input.kind, input.saleId);
      if (document.cancelled)
        throw new ConflictException("La venta está anulada.");
      const lines = [];
      let total = 0n;
      for (const item of input.items) {
        const original = document.items.find(
          (line: any) => Number(line.detailId) === item.detailId,
        );
        if (
          !original ||
          item.quantity > Number(original.quantity) - Number(original.returned)
        )
          throw new ConflictException(
            "La cantidad supera las unidades disponibles para devolver.",
          );
        const previous = BigInt(original.returned),
          quantity = BigInt(original.quantity),
          net = cents(original.total),
          amount =
            (net * (previous + BigInt(item.quantity))) / quantity -
            (net * previous) / quantity;
        total += amount;
        lines.push({
          ...item,
          restock: item.restock && stockControlled && tracked,
          productId: original.productId,
          unitPrice: original.unitPrice,
          amount: amountString(amount),
          name: original.name,
          code: original.code,
        });
      }
      if (total <= 0n || total > MAX)
        throw new ConflictException(
          "El importe de la devolución está fuera de rango.",
        );
      const pending = client
        ? await this.clients.pendingSale(c, Number(client.id), input.saleId)
        : 0n;
      const applied = pending < total ? pending : total,
        refund = total - applied;
      assertTotal(input.refunds, amountString(refund));
      const till =
        refund > 0n
          ? await lockTill(c, actor, input.tillId ?? undefined, document.local)
          : null;
      // Bloqueo ordenado de los productos, igual que en ventas y ajustes de stock.
      for (const line of [...lines].sort((a, b) => a.productId - b.productId))
        if (line.restock) {
          const [products] = await c.execute<RowDataPacket[]>(
            "SELECT e.activo FROM Produto p JOIN producto_estado e ON e.producto_id=p.Id WHERE p.Id=? FOR UPDATE",
            [line.productId],
          );
          if (!products[0]?.activo)
            throw new ConflictException(
              "Reactivá el producto antes de devolverlo al stock vendible.",
            );
          const [stocks] = await c.execute<RowDataPacket[]>(
            "SELECT Id,Stock,Stock_Minimo FROM Stock_Producto WHERE Id_Producto=? AND Local=? FOR UPDATE",
            [line.productId, document.local],
          );
          const stock = stocks[0];
          if (!stock || Number(stock.Stock) + line.quantity > 2147483647)
            throw new ConflictException("El stock no admite la devolución.");
          (line as any).stock = stock;
        }
      const [note] = await c.execute<ResultSetHeader>(
        "INSERT INTO Nota_Credito(Id_Remito,Id_Venta_Minorista,Id_Usuario,Local,Fecha,Motivo,Monto_Total,Monto_Aplicado_Cuenta,Request_Id,Solicitud) VALUES (?,?,?,?,?,?,?,?,?,?)",
        [
          input.kind === "wholesale" ? input.saleId : null,
          input.kind === "retail" ? input.saleId : null,
          actor,
          document.local,
          dbDate(),
          input.reason,
          amountString(total),
          amountString(applied),
          input.requestId,
          JSON.stringify(input),
        ],
      );
      for (const line of lines) {
        await c.execute(
          "INSERT INTO Detalle_Nota_Credito(Id_Nota_Credito,Id_Detalle_Remito,Id_Detalle_Venta_Minorista,Cantidad,Precio_Unitario,Importe,Reingresa_Stock) VALUES (?,?,?,?,?,?,?)",
          [
            note.insertId,
            input.kind === "wholesale" ? line.detailId : null,
            input.kind === "retail" ? line.detailId : null,
            line.quantity,
            line.unitPrice,
            line.amount,
            line.restock ? 1 : 0,
          ],
        );
        if (line.restock) {
          const stock = (line as any).stock;
          await c.execute(
            "UPDATE Stock_Producto SET Stock=Stock+? WHERE Id=?",
            [line.quantity, stock.Id],
          );
          const before = {
            productId: line.productId,
            name: line.name,
            code: line.code,
            local: document.local,
            stock: Number(stock.Stock),
            minimum: stock.Stock_Minimo,
          };
          await writeAudit(c, actor, "stock", "ingreso", stock.Id, before, {
            ...before,
            stock: before.stock + line.quantity,
            quantity: line.quantity,
            reason: `Devolución - Nota de crédito ${note.insertId}`,
            requestId: input.requestId,
          });
        }
      }
      for (const value of input.refunds) {
        const [r] = await c.execute<ResultSetHeader>(
          "INSERT INTO Reintegro_Cliente(Id_Nota_Credito,Id_Usuario,Fecha,Monto,Medio_Pago,Referencia) VALUES (?,?,?,?,?,?)",
          [
            note.insertId,
            actor,
            dbDate(),
            value.amount,
            value.method,
            value.reference,
          ],
        );
        await postCash(
          c,
          actor,
          till!.Id,
          { refund: r.insertId },
          value.amount,
          value.method,
          "egreso",
          `reintegro:${r.insertId}`,
          `Reintegro - Nota de crédito ${note.insertId}`,
        );
      }
      const balance = client
        ? amountString(cents(client.balance) - applied)
        : null;
      if (client)
        await c.execute("UPDATE Cuenta_Cte SET Saldo=? WHERE Id=?", [
          balance,
          client.accountId,
        ]);
      const result = {
        id: note.insertId,
        kind: input.kind,
        saleId: input.saleId,
        clientId: client?.id ?? null,
        accountId: client?.accountId ?? null,
        amount: amountString(total),
        applied: amountString(applied),
        refund: amountString(refund),
        balance,
        reason: input.reason,
        reference: `Nota de crédito ${note.insertId}`,
        requestId: input.requestId,
        items: lines.map(({ stock, ...line }: any) => line),
        operation: "devolucion",
      };
      await writeAudit(
        c,
        actor,
        "notas_credito",
        "devolucion",
        note.insertId,
        client ? { clientId: client.id, balance: client.balance } : undefined,
        result,
      );
      return result;
    });
  }
  async notes(input: Record<string, unknown>) {
    const q = businessQuery(input),
      { conditions, params } = businessWhere(q, "n");
    if (q.search) {
      conditions.push(
        "(LOCATE(?,n.Motivo)>0 OR LOCATE(?,CAST(n.Id AS CHAR))>0)",
      );
      params.push(q.search, q.search);
    }
    const where = conditions.length ? " WHERE " + conditions.join(" AND ") : "";
    const [items] = await this.db.pool.query<RowDataPacket[]>(
      "SELECT n.Id AS id,n.Id_Remito AS wholesaleId,n.Id_Venta_Minorista AS retailId,n.Fecha AS date,n.Local AS local,n.Motivo AS reason,n.Monto_Total AS amount,n.Monto_Aplicado_Cuenta AS applied FROM Nota_Credito n" +
        where +
        " ORDER BY n.Id DESC LIMIT ? OFFSET ?",
      [...params, q.pageSize, (q.page - 1) * q.pageSize],
    );
    const [count] = await this.db.pool.query<RowDataPacket[]>(
      "SELECT COUNT(*) AS total FROM Nota_Credito n" + where,
      params,
    );
    return {
      items: items.map((r) => ({ ...r, occurredAt: iso(r.date) })),
      total: Number(count[0].total),
      page: q.page,
      pageSize: q.pageSize,
    };
  }
  async note(key: string) {
    const id = idValue(key),
      [rows] = await this.db.pool.execute<RowDataPacket[]>(
        "SELECT * FROM Nota_Credito WHERE Id=?",
        [id],
      );
    if (!rows[0]) throw new NotFoundException("Nota de crédito no encontrada.");
    const [items] = await this.db.pool.execute<RowDataPacket[]>(
      "SELECT n.Id AS id,n.Cantidad AS quantity,n.Precio_Unitario AS unitPrice,n.Importe AS amount,n.Reingresa_Stock AS restock,COALESCE(n.Id_Detalle_Remito,n.Id_Detalle_Venta_Minorista) AS sourceDetailId,p.Nombre AS name,p.`Código` AS code FROM Detalle_Nota_Credito n LEFT JOIN Detalle_Remito r ON r.Id=n.Id_Detalle_Remito LEFT JOIN Detalle_Venta_Minorista v ON v.Id=n.Id_Detalle_Venta_Minorista JOIN Produto p ON p.Id=COALESCE(r.Id_Producto,v.Id_Producto) WHERE n.Id_Nota_Credito=?",
      [id],
    );
    const [refunds] = await this.db.pool.execute<RowDataPacket[]>(
      "SELECT Monto AS amount,Medio_Pago AS method,Referencia AS reference FROM Reintegro_Cliente WHERE Id_Nota_Credito=?",
      [id],
    );
    const h = rows[0],
      source = await this.document(
        h.Id_Remito ? "wholesale" : "retail",
        Number(h.Id_Remito ?? h.Id_Venta_Minorista),
      );
    const frozenItems = items.map((row) => {
      const original = source.items.find(
        (line: any) => Number(line.detailId) === Number(row.sourceDetailId),
      );
      return {
        ...row,
        name: original?.name ?? row.name,
        code: original?.code ?? row.code,
      };
    });
    return {
      id,
      number: String(id),
      kind: "credit",
      date: iso(h.Fecha),
      local: h.Local,
      clientName: source.clientName,
      cuit: source.cuit,
      address: source.address,
      note: h.Motivo,
      amount: h.Monto_Total,
      applied: h.Monto_Aplicado_Cuenta,
      sourceNumber: source.number,
      wholesaleId: h.Id_Remito,
      retailId: h.Id_Venta_Minorista,
      items: frozenItems,
      refunds,
    };
  }
}
