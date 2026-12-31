// #==========# CORRECCIÓN ATÓMICA: COMPROBANTE + STOCK + DIFERENCIAS DE CAJA #==========#
import {
  Injectable,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from "@nestjs/common";
import { createHash } from "node:crypto";
import type {
  PoolConnection,
  RowDataPacket,
  ResultSetHeader,
} from "mysql2/promise";
import { DatabaseService } from "../database/database.service.js";
import { ClientsRepository } from "../clients/clients.repository.js";
import {
  BALANCE_ROLES,
  cents,
  amountString,
  PAYMENT_METHODS,
} from "../clients/clients.validation.js";
import { writeAudit } from "../audit/audit.writer.js";
import { CommerceService } from "./commerce.service.js";
import { assertTotal, lineAmounts } from "./commerce.validation.js";
import {
  cashSummary,
  dbDate,
  lockTill,
  postCash,
  signed,
} from "./cash.core.js";
import {
  rememberStock,
  saleTracked,
  stockControl,
} from "../settings/stock-policy.js";
import { parseRetailJson } from "./retail-state.js";
import {
  retailCorrectionInput,
  canonicalRetailJson,
  type RetailCorrectionInput,
} from "./retail-corrections.validation.js";

const MAX = 9999999999999999999999n;
const sumMethod = (
  payments: { amount: string; method: string }[],
  method: string,
) =>
  payments
    .filter((p) => p.method === method)
    .reduce((sum, p) => sum + cents(p.amount), 0n);

@Injectable()
export class RetailCorrectionsService {
  constructor(
    private readonly db: DatabaseService,
    private readonly clients: ClientsRepository,
    private readonly commerce: CommerceService,
  ) {}

  async history(id: number) {
    const [sale] = await this.db.pool.execute<RowDataPacket[]>(
      "SELECT Id FROM Venta_Minorista WHERE Id=?",
      [id],
    );
    if (!sale.length) throw new NotFoundException("Venta no encontrada.");
    const [rows] = await this.db.pool.execute<RowDataPacket[]>(
      "SELECT k.id,k.version,k.estado,k.motivo,k.fecha_ms,u.Nombre AS editor,k.datos_antes,k.datos_despues,k.efectos FROM venta_minorista_correccion k JOIN Usuario u ON u.Id=k.editor_id WHERE k.venta_id=? ORDER BY k.version DESC",
      [id],
    );
    return {
      items: rows.map((r) => ({
        id: r.id,
        version: r.version,
        state: r.estado,
        reason: r.motivo,
        editor: r.editor,
        date: new Date(Number(r.fecha_ms)).toISOString(),
        before: parseRetailJson(r.datos_antes),
        after: parseRetailJson(r.datos_despues),
        effects: parseRetailJson(r.efectos),
      })),
    };
  }
  preview(actor: string, id: number, body: unknown) {
    return this.perform(actor, id, body, false);
  }
  save(actor: string, id: number, body: unknown) {
    return this.perform(actor, id, body, true);
  }

  private perform(actor: string, id: number, body: unknown, apply: boolean) {
    const input = retailCorrectionInput(body);
    return this.clients.transaction(actor, async (c, role) => {
      if (!BALANCE_ROLES.includes(role))
        throw new ForbiddenException(
          "Solo administración puede corregir o anular ventas.",
        );
      // Lecturas actuales con bloqueo: tampoco se admite una devolución concurrente.
      const [sales] = await c.execute<RowDataPacket[]>(
        "SELECT Id FROM Venta_Minorista WHERE Id=? FOR UPDATE",
        [id],
      );
      if (!sales.length) throw new NotFoundException("Venta no encontrada.");
      const [previous] = await c.execute<RowDataPacket[]>(
        "SELECT id,venta_id,version,estado,solicitud FROM venta_minorista_correccion WHERE editor_id=? AND request_id=? FOR UPDATE",
        [actor, input.requestId],
      );
      if (previous.length) {
        const old = previous[0];
        if (
          Number(old.venta_id) !== id ||
          canonicalRetailJson(parseRetailJson(old.solicitud)) !==
            canonicalRetailJson(input)
        )
          throw new ConflictException(
            "El identificador ya se utilizó con otros datos.",
          );
        if (!apply)
          throw new ConflictException(
            "Esta solicitud ya fue aplicada. Actualizá el historial antes de preparar otra corrección.",
          );
        return {
          id,
          correctionId: old.id,
          version: old.version,
          cancelled: old.estado === "anulada",
          replayed: true,
        };
      }
      const before: any = await this.commerce.document("retail", id, c);
      if (before.cancelled)
        throw new ConflictException("La venta ya está anulada.");
      if (before.version !== input.version)
        throw new ConflictException(
          "La venta cambió. Cerrá y volvé a abrir la ventana.",
        );
      const [returns] = await c.execute<RowDataPacket[]>(
        "SELECT Id FROM Nota_Credito WHERE Id_Venta_Minorista=? FOR UPDATE",
        [id],
      );
      if (returns.length)
        throw new ConflictException(
          "Esta venta tiene devoluciones. No se puede corregir ni anular.",
        );
      const plan = await this.prepare(c, actor, before, input);
      const previewToken = createHash("sha256")
        .update(
          canonicalRetailJson({
            input: { ...input, previewToken: undefined },
            plan,
          }),
        )
        .digest("hex");
      if (!apply) return { ...plan, previewToken };
      if (input.previewToken !== previewToken)
        throw new ConflictException(
          "Los datos cambiaron o falta la vista previa. Revisá nuevamente los efectos antes de confirmar.",
        );
      const now = Date.now(),
        version = before.version + 1;
      const effects: any = {
        stock: [],
        cash: [],
        tillId: plan.tillId,
        stockApplied: plan.stockApplied,
        stockTrackingInterrupted: plan.stockTrackingInterrupted,
      };
      // Una edición de nota o cobro no pierde la trazabilidad de las unidades originales.
      if (plan.stockTrackingInterrupted)
        await rememberStock(c, "retail", id, false);
      for (const stock of plan.stock) {
        await c.execute("UPDATE Stock_Producto SET Stock=? WHERE Id=?", [
          stock.after,
          stock.id,
        ]);
        const snapshot = {
          productId: stock.productId,
          code: stock.code,
          name: stock.name,
          local: before.local,
          minimum: stock.minimum,
          stock: stock.before,
        };
        await writeAudit(
          c,
          actor,
          "stock",
          stock.delta > 0 ? "ingreso" : "egreso",
          stock.id,
          snapshot,
          {
            ...snapshot,
            stock: stock.after,
            quantity: Math.abs(stock.delta),
            reason: `Corrección ${before.number}: ${input.reason}`,
            requestId: input.requestId,
          },
        );
        const [audit] = await c.query<RowDataPacket[]>(
          "SELECT LAST_INSERT_ID() AS id",
        );
        effects.stock.push({ ...stock, auditId: Number(audit[0].id) });
      }
      const after: any = {
        ...plan.after,
        version,
        correctedAt: new Date(now).toISOString(),
        correctionReason: input.reason,
      };
      if (!input.cancel) {
        await c.execute(
          "UPDATE Venta_Minorista SET Id_Cliente=?,Monto_Total=?,Descuento_Total=?,Observacion=? WHERE Id=?",
          [after.clientId, after.amount, after.discount, after.note, id],
        );
        const retained = new Set(
          after.items.map((line: any) => line.productId),
        );
        for (const line of before.items)
          if (!retained.has(line.productId))
            await c.execute(
              "DELETE FROM Detalle_Venta_Minorista WHERE Id=? AND Id_Venta_Minorista=?",
              [line.detailId, id],
            );
        for (const line of after.items) {
          const values = [
            line.quantity,
            line.unitPrice,
            line.discount,
            line.totalDiscount,
            line.total,
            line.name,
            line.code,
          ];
          if (line.detailId)
            await c.execute(
              "UPDATE Detalle_Venta_Minorista SET Cantidad=?,Precio_Unitario=?,Descuento=?,Total_Descuento=?,Subtotal=?,Producto_Nombre=?,Producto_Codigo=? WHERE Id=? AND Id_Venta_Minorista=?",
              [...values, line.detailId, id],
            );
          else {
            const [created] = await c.execute<ResultSetHeader>(
              "INSERT INTO Detalle_Venta_Minorista(Id_Venta_Minorista,Id_Producto,Cantidad,Precio_Unitario,Descuento,Total_Descuento,Subtotal,Producto_Nombre,Producto_Codigo) VALUES (?,?,?,?,?,?,?,?,?)",
              [id, line.productId, ...values],
            );
            line.detailId = created.insertId;
          }
        }
        // Los cobros antiguos son soporte del libro de caja y permanecen inmutables.
        for (const payment of after.payments)
          if (!payment.id) {
            const [created] = await c.execute<ResultSetHeader>(
              "INSERT INTO Cobro_Minorista(Id_Venta_Minorista,Id_Usuario,Fecha,Monto,Medio_Pago,Referencia) VALUES (?,?,?,?,?,?)",
              [
                id,
                actor,
                dbDate(now),
                payment.amount,
                payment.method,
                payment.reference,
              ],
            );
            payment.id = created.insertId;
          }
      }
      for (const cash of plan.cash) {
        const source = (
          cash.type === "ingreso" ? after.payments : before.payments
        ).find((p: any) => p.method === cash.method);
        await postCash(
          c,
          actor,
          plan.tillId!,
          { collection: source.id },
          cash.amount,
          cash.method,
          cash.type,
          `minorista-correccion:${id}:${version}:${cash.method}`,
          `Corrección ${before.number} v${version}: ${input.reason}`,
        );
        const [movement] = await c.query<RowDataPacket[]>(
          "SELECT LAST_INSERT_ID() AS id",
        );
        effects.cash.push({
          ...cash,
          movementId: Number(movement[0].id),
          collectionId: source.id,
        });
      }
      const [created] = await c.execute<ResultSetHeader>(
        "INSERT INTO venta_minorista_correccion(venta_id,version,estado,motivo,datos_antes,datos_despues,solicitud,efectos,editor_id,fecha_ms,request_id) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
        [
          id,
          version,
          input.cancel ? "anulada" : "corregida",
          input.reason,
          JSON.stringify(before),
          JSON.stringify(after),
          JSON.stringify(input),
          JSON.stringify(effects),
          actor,
          now,
          input.requestId,
        ],
      );
      await writeAudit(
        c,
        actor,
        "ventas_minoristas",
        input.cancel ? "anular" : "editar",
        id,
        before,
        {
          ...after,
          reason: input.reason,
          correctionId: created.insertId,
          effects,
          requestId: input.requestId,
        },
      );
      return {
        id,
        correctionId: created.insertId,
        version,
        cancelled: input.cancel,
      };
    });
  }

  // La misma preparación se repite al guardar; nunca se aceptan precios o totales del navegador.
  private async prepare(
    c: PoolConnection,
    actor: string,
    before: any,
    input: RetailCorrectionInput,
  ) {
    const controlEnabled = await stockControl(c),
      tracked = await saleTracked(c, "retail", before.id);
    let clientName = before.clientName,
      cuit = before.cuit,
      address = before.address;
    if (!input.cancel && input.clientId !== before.clientId) {
      const client =
        input.clientId === null
          ? null
          : await this.clients.get(input.clientId, c, true);
      if (client && !client.active)
        throw new ConflictException("El cliente está dado de baja.");
      clientName = client?.name ?? "Consumidor final";
      cuit = client?.cuit ?? null;
      address = client?.address ?? "";
    }
    // Caja antes que productos: mismo orden de bloqueos que una venta nueva.
    const samePayments =
      canonicalRetailJson(
        before.payments.map((p: any) => ({
          amount: p.amount,
          method: p.method,
          reference: p.reference,
        })),
      ) === canonicalRetailJson(input.payments);
    const payments = input.cancel
      ? []
      : samePayments
        ? before.payments
        : input.payments.map((p) => ({ ...p }));
    const cash = PAYMENT_METHODS.map((method) => ({
      method,
      delta: sumMethod(payments, method) - sumMethod(before.payments, method),
    }))
      .filter((p) => p.delta !== 0n)
      .map((p) => ({
        method: p.method,
        amount: amountString(p.delta < 0n ? -p.delta : p.delta),
        type: (p.delta > 0n ? "ingreso" : "egreso") as "ingreso" | "egreso",
      }));
    let tillId: number | null = null;
    if (cash.length) {
      const till = await lockTill(
        c,
        actor,
        input.tillId ?? undefined,
        before.local,
      );
      tillId = Number(till.Id);
      const summary = await cashSummary(c, till),
        delta =
          sumMethod(payments, "efectivo") -
          sumMethod(before.payments, "efectivo");
      const available = summary.expectedCash.startsWith("-")
        ? -cents(summary.expectedCash.slice(1))
        : cents(summary.expectedCash);
      if (available + delta < 0n || available + delta > MAX)
        throw new ConflictException(
          "La caja no tiene efectivo suficiente o el saldo quedaría fuera de rango.",
        );
    }
    const stock: any[] = [],
      items: any[] = [];
    let total = 0n,
      discount = 0n;
    const productIds = [
      ...new Set<number>([
        ...before.items.map((l: any) => Number(l.productId)),
        ...input.items.map((l) => l.productId),
      ]),
    ].sort((a, b) => a - b);
    for (const productId of productIds) {
      const old = before.items.find((l: any) => l.productId === productId),
        next = input.items.find((l) => l.productId === productId);
      const delta = (old?.quantity ?? 0) - (next?.quantity ?? 0);
      const [products] = await c.execute<RowDataPacket[]>(
        "SELECT p.Id,p.Nombre AS name,p.`Código` AS code,p.Precio_Minorista AS price,e.activo FROM Produto p JOIN producto_estado e ON e.producto_id=p.Id WHERE p.Id=? FOR UPDATE",
        [productId],
      );
      const product = products[0];
      if ((!old && next) || (delta !== 0 && controlEnabled && tracked)) {
        if (!product?.activo)
          throw new ConflictException(
            "Reactivá el producto antes de agregarlo o modificar sus existencias.",
          );
      }
      if (next) {
        const unitPrice = old?.unitPrice ?? product?.price;
        if (!unitPrice || cents(unitPrice) <= 0n)
          throw new ConflictException(
            "Producto sin precio minorista positivo.",
          );
        const amounts = lineAmounts(unitPrice, next.quantity, next.discount);
        total += cents(amounts.total);
        discount += cents(amounts.totalDiscount);
        items.push({
          ...next,
          ...amounts,
          unitPrice,
          name: old?.name ?? product.name,
          code: old?.code ?? product.code,
          detailId: old?.detailId ?? null,
          returned: 0,
        });
      }
      if (delta !== 0 && controlEnabled && tracked) {
        const [stocks] = await c.execute<RowDataPacket[]>(
          "SELECT Id,Stock,Stock_Minimo FROM Stock_Producto WHERE Id_Producto=? AND Local=? FOR UPDATE",
          [productId, before.local],
        );
        const row = stocks[0],
          after = Number(row?.Stock ?? -2147483648) + delta;
        if (!row || after < 0 || after > 2147483647)
          throw new ConflictException(
            `Stock insuficiente o fuera de rango: ${old?.name ?? product?.name}.`,
          );
        stock.push({
          id: row.Id,
          productId,
          name: old?.name ?? product.name,
          code: old?.code ?? product.code,
          minimum: row.Stock_Minimo,
          before: Number(row.Stock),
          after,
          delta,
        });
      }
    }
    if (total > MAX || discount > MAX)
      throw new ConflictException(
        "El importe supera la capacidad del sistema.",
      );
    if (!input.cancel) assertTotal(input.payments, amountString(total));
    const after = {
      ...before,
      clientId: input.cancel ? before.clientId : input.clientId,
      clientName,
      cuit,
      address,
      note: input.cancel ? before.note : input.note,
      amount: input.cancel ? before.amount : amountString(total),
      discount: input.cancel ? before.discount : amountString(discount),
      cancelled: input.cancel,
      items: input.cancel ? before.items : items,
      payments,
    };
    if (
      !input.cancel &&
      before.clientId === after.clientId &&
      before.note === after.note &&
      samePayments &&
      JSON.stringify(
        before.items
          .map((l: any) => [l.productId, l.quantity, l.discount])
          .sort((a: any, b: any) => a[0] - b[0]),
      ) ===
        JSON.stringify(items.map((l) => [l.productId, l.quantity, l.discount]))
    )
      throw new ConflictException("No hay cambios para guardar.");
    return {
      before,
      after,
      stock,
      cash,
      tillId,
      stockApplied: controlEnabled && tracked,
      controlEnabled,
      stockTrackingInterrupted:
        !controlEnabled &&
        (input.cancel ||
          productIds.some(
            (productId) =>
              (before.items.find((line: any) => line.productId === productId)
                ?.quantity ?? 0) !==
              (input.items.find((line) => line.productId === productId)
                ?.quantity ?? 0),
          )),
      amountDifference: signed(
        (input.cancel ? 0n : total) - cents(before.amount),
      ),
    };
  }
}
