import {
  stockControl,
  saleTracked,
  rememberStock,
} from "../settings/stock-policy.js";
// #==========# CORREGIR O ANULAR EN UNA TRANSACCIÓN, CONSERVANDO EL ORIGINAL #==========#
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type { PoolConnection, RowDataPacket } from "mysql2/promise";
import { ClientsRepository } from "./clients.repository.js";
import { BALANCE_ROLES, amountString, cents } from "./clients.validation.js";
import { idValue } from "../administration/validation.js";
import { lineAmounts } from "../sales/commerce.validation.js";
import { lockTill, postCash } from "../sales/cash.core.js";
import { writeAudit } from "../audit/audit.writer.js";
import { correctionInput, validateLedger } from "./corrections.validation.js";

const parse = (value: any) =>
  typeof value === "string" ? JSON.parse(value) : value;
type SaleLine = {
  productId: number;
  quantity: number;
  unitPrice: string;
  total: string;
  name: string;
  code?: string;
  discount?: string;
  totalDiscount?: string;
};

@Injectable()
export class MovementCorrectionsService {
  constructor(private readonly clients: ClientsRepository) {}
  correct(actorId: string, clientKey: string, eventKey: string, body: unknown) {
    const clientId = idValue(clientKey),
      eventId = idValue(eventKey),
      input = correctionInput(body);
    return this.clients.transaction(actorId, async (connection, role) => {
      if (!BALANCE_ROLES.includes(role))
        throw new ForbiddenException(
          "Solo Administración General o el Administrador pueden corregir movimientos.",
        );
      const [previous] = await connection.execute<RowDataPacket[]>(
        "SELECT detalle FROM auditoria_eventos WHERE actor_id=? AND modulo='correcciones_clientes' AND JSON_UNQUOTE(JSON_EXTRACT(detalle,'$.after.requestId'))=? LIMIT 1",
        [actorId, input.requestId],
      );
      if (previous.length) {
        const result = parse(previous[0].detalle).after;
        if (
          result.clientId !== clientId ||
          result.originalEventId !== eventId ||
          JSON.stringify(correctionInput(result.input)) !==
            JSON.stringify(input)
        )
          throw new ConflictException(
            "Ese identificador ya se usó para otra corrección.",
          );
        return { ...result, replayed: true };
      }
      const [used] = await connection.execute<RowDataPacket[]>(
        "SELECT id FROM auditoria_eventos WHERE actor_id=? AND modulo IN ('pagos_clientes','cuentas_clientes','ventas') AND JSON_UNQUOTE(JSON_EXTRACT(detalle,'$.after.requestId'))=? LIMIT 1",
        [actorId, input.requestId],
      );
      if (used.length)
        throw new ConflictException(
          "Ese identificador ya se usó para otro movimiento.",
        );
      const controlEnabled = await stockControl(connection);
      const client = await this.clients.get(clientId, connection, true);
      if (!client.active)
        throw new ConflictException(
          "Reactivá el cliente antes de corregir sus movimientos.",
        );
      const [events] = await connection.execute<RowDataPacket[]>(
        "SELECT id,fecha_ms,modulo,accion,registro_id,detalle FROM auditoria_eventos WHERE id=? AND modulo IN ('cuentas_clientes','pagos_clientes','ventas') FOR UPDATE",
        [eventId],
      );
      const event = events[0],
        original = event ? parse(event.detalle).after : null;
      if (
        !event ||
        original?.clientId !== clientId ||
        !["saldo_inicial", "pagar", "crear"].includes(event.accion)
      )
        throw new NotFoundException(
          "No se encontró ese movimiento en la cuenta.",
        );
      const [states] = await connection.execute<RowDataPacket[]>(
        "SELECT version,anulado,datos FROM movimiento_correccion WHERE evento_id=? FOR UPDATE",
        [eventId],
      );
      const state = states[0],
        version = state ? Number(state.version) : 0;
      if (version !== input.expectedVersion)
        throw new ConflictException(
          "El movimiento cambió. Actualizá el historial antes de corregir.",
        );
      if (state?.anulado)
        throw new ConflictException("El movimiento ya está anulado.");
      const current = state ? parse(state.datos) : original;
      const [returns] = await connection.execute<RowDataPacket[]>(
        `SELECT n.Id FROM Nota_Credito n JOIN Remito r ON r.Id=n.Id_Remito WHERE r.Id_Cliente=? AND (n.Id_Remito=? OR n.Fecha>=?) LIMIT 1`,
        [
          clientId,
          event.modulo === "ventas" ? event.registro_id : -1,
          new Date(Number(event.fecha_ms))
            .toISOString()
            .slice(0, 23)
            .replace("T", " "),
        ],
      );
      if (returns.length)
        throw new ConflictException(
          "El movimiento tiene devoluciones posteriores. No se puede modificar retroactivamente.",
        );

      const sale = event.modulo === "ventas",
        payment = event.modulo === "pagos_clientes",
        cancel = input.mode === "cancel";
      let next = { ...current };
      if (!cancel) {
        if (sale) {
          if (
            input.amount !== undefined ||
            input.method !== undefined ||
            input.reference !== undefined
          )
            throw new BadRequestException(
              "El importe de una venta se calcula con sus productos, no se edita directamente.",
            );
          if (input.note !== undefined && input.note.length > 75)
            throw new BadRequestException(
              "La observación del remito admite 75 caracteres.",
            );
          const originalItems: SaleLine[] = current.items;
          const items =
            input.items ??
            originalItems.map(({ productId, quantity }) => ({
              productId,
              quantity,
            }));
          if (
            items.length !== originalItems.length ||
            items.some(
              (item) =>
                !originalItems.some((old) => old.productId === item.productId),
            )
          )
            throw new BadRequestException(
              "Para cambiar los productos, anulá este remito y registrá uno correcto.",
            );
          next.items = items.map((item) => {
            const old = originalItems.find(
              (old) => old.productId === item.productId,
            )!;
            return {
              ...old,
              quantity: item.quantity,
              ...lineAmounts(
                old.unitPrice,
                item.quantity,
                old.discount ?? "0.00",
              ),
            };
          });
          next.amount = amountString(
            next.items.reduce(
              (sum: bigint, item: SaleLine) => sum + cents(item.total),
              0n,
            ),
          );
          next.note = input.note ?? current.note;
        } else {
          if (input.items !== undefined)
            throw new BadRequestException(
              "Este movimiento no tiene productos.",
            );
          if (
            !payment &&
            (input.method !== undefined ||
              input.reference !== undefined ||
              input.note !== undefined)
          )
            throw new BadRequestException(
              "El saldo inicial solo permite corregir el importe.",
            );
          next.amount = input.amount ?? current.amount;
          if (payment) {
            next.method = input.method ?? current.method;
            next.reference = input.reference ?? current.reference;
            next.note = input.note ?? current.note;
          }
        }
      }
      const effective = cancel ? 0n : cents(next.amount),
        oldAmount = cents(current.amount);
      const newBalance =
        cents(client.balance) + (effective - oldAmount) * (payment ? -1n : 1n);
      if (newBalance < 0n)
        throw new ConflictException(
          "La corrección dejaría saldo a favor. Corregí o anulá primero los pagos asociados.",
        );
      if (
        newBalance > 9999999999999999999999n ||
        effective > 9999999999999999999999n
      )
        throw new ConflictException(
          "El importe supera la capacidad de la cuenta.",
        );
      const balance = amountString(newBalance);
      if (sale)
        await this.correctStock(
          connection,
          actorId,
          event.registro_id,
          current,
          next,
          cancel,
          input.reason,
          input.requestId,
          controlEnabled,
        );
      else if (payment && !cancel)
        await connection.execute(
          "UPDATE Pago_Cte SET Monto=? WHERE Id=? AND ID_Cliente=?",
          [next.amount, current.paymentId, clientId],
        );
      if (payment) {
        const [cash] = await connection.execute<RowDataPacket[]>(
          "SELECT t.Local FROM Movimiento_Caja m JOIN Caja_Turno t ON t.Id=m.Id_Caja_Turno WHERE m.Id_Pago_Cte=? ORDER BY m.Id LIMIT 1",
          [current.paymentId],
        );
        if (cash.length) {
          const till = await lockTill(
            connection,
            actorId,
            input.tillId,
            Number(cash[0].Local),
          );
          const old = cents(current.amount),
            value = cancel ? 0n : cents(next.amount);
          if (current.method === next.method) {
            const delta = value - old;
            if (delta !== 0n)
              await postCash(
                connection,
                actorId,
                till.Id,
                { payment: current.paymentId },
                amountString(delta < 0n ? -delta : delta),
                current.method,
                delta > 0n ? "ingreso" : "egreso",
                `correccion:${input.requestId}:delta`,
                input.reason,
              );
          } else {
            await postCash(
              connection,
              actorId,
              till.Id,
              { payment: current.paymentId },
              current.amount,
              current.method,
              "egreso",
              `correccion:${input.requestId}:antes`,
              input.reason,
            );
            if (value > 0n)
              await postCash(
                connection,
                actorId,
                till.Id,
                { payment: current.paymentId },
                next.amount,
                next.method,
                "ingreso",
                `correccion:${input.requestId}:despues`,
                input.reason,
              );
          }
        }
      }
      next = { ...next, balance };
      await connection.execute(
        `INSERT INTO movimiento_correccion(evento_id,cuenta_id,pago_id,remito_id,version,anulado,monto,datos,editor_id,fecha_ms)
        VALUES (?,?,?,?,?,?,?,?,?,?) ON DUPLICATE KEY UPDATE version=VALUES(version),anulado=VALUES(anulado),monto=VALUES(monto),datos=VALUES(datos),editor_id=VALUES(editor_id),fecha_ms=VALUES(fecha_ms)`,
        [
          eventId,
          client.accountId,
          payment ? current.paymentId : null,
          sale ? event.registro_id : null,
          version + 1,
          cancel ? 1 : 0,
          amountString(effective),
          JSON.stringify(next),
          actorId,
          Date.now(),
        ],
      );
      await connection.execute("UPDATE Cuenta_Cte SET Saldo=? WHERE Id=?", [
        balance,
        client.accountId,
      ]);
      const [ledger] = await connection.execute<RowDataPacket[]>(
        `SELECT e.id,e.fecha_ms,e.modulo,e.detalle,c.datos,c.anulado FROM auditoria_eventos e LEFT JOIN movimiento_correccion c ON c.evento_id=e.id
        WHERE e.modulo IN ('cuentas_clientes','pagos_clientes','ventas','notas_credito') AND e.accion IN ('saldo_inicial','pagar','crear','devolucion') AND JSON_EXTRACT(e.detalle,'$.after.clientId')=?`,
        [clientId],
      );
      validateLedger(
        ledger.map((row) => ({
          id: Number(row.id),
          dateMs: Number(row.fecha_ms),
          amount:
            row.modulo === "notas_credito"
              ? parse(row.detalle).after.applied
              : (row.datos ? parse(row.datos) : parse(row.detalle).after)
                  .amount,
          payment: ["pagos_clientes", "notas_credito"].includes(row.modulo),
          cancelled: Boolean(row.anulado),
        })),
        balance,
      );
      const result = {
        clientId,
        clientName: client.name,
        accountId: client.accountId,
        balance,
        amount: amountString(effective),
        originalEventId: eventId,
        version: version + 1,
        cancelled: cancel,
        reason: input.reason,
        requestId: input.requestId,
        operation: cancel ? "anular" : "editar",
        movement: next,
        input,
      };
      await writeAudit(
        connection,
        actorId,
        "correcciones_clientes",
        cancel ? "anular" : "editar",
        eventId,
        {
          clientId,
          accountId: client.accountId,
          balance: client.balance,
          movement: current,
          originalEventId: eventId,
          version,
        },
        result,
      );
      return { ...result, replayed: false };
    });
  }
  private async correctStock(
    connection: PoolConnection,
    actorId: string,
    remitoId: number,
    current: any,
    next: any,
    cancel: boolean,
    reason: string,
    requestId: string,
    controlEnabled: boolean,
  ) {
    const tracked = await saleTracked(connection, "wholesale", remitoId);
    if (!controlEnabled)
      await rememberStock(connection, "wholesale", remitoId, false);
    const lines: SaleLine[] = [...current.items].sort(
      (a: SaleLine, b: SaleLine) => a.productId - b.productId,
    );
    for (const line of controlEnabled && tracked ? lines : []) {
      const quantity = cancel
        ? 0
        : (next.items as SaleLine[]).find(
            (item) => item.productId === line.productId,
          )!.quantity;
      const delta = line.quantity - quantity;
      if (delta === 0) continue;
      const [products] = await connection.execute<RowDataPacket[]>(
        "SELECT e.activo FROM Produto p JOIN producto_estado e ON e.producto_id=p.Id WHERE p.Id=? FOR UPDATE",
        [line.productId],
      );
      if (!products[0]?.activo)
        throw new ConflictException(
          "Reactivá el producto antes de corregir un remito que modifica sus existencias.",
        );
      const [stocks] = await connection.execute<RowDataPacket[]>(
        "SELECT Id,Stock,Stock_Minimo FROM Stock_Producto WHERE Id_Producto=? AND Local=? FOR UPDATE",
        [line.productId, current.local],
      );
      const stock = stocks[0],
        amount = stock ? Number(stock.Stock) + delta : -1;
      if (!stock || amount < 0 || amount > 2147483647)
        throw new ConflictException(
          "El stock no permite aplicar esta corrección en el local original.",
        );
      await connection.execute("UPDATE Stock_Producto SET Stock=? WHERE Id=?", [
        amount,
        stock.Id,
      ]);
      const before = {
        productId: line.productId,
        code: line.code,
        name: line.name,
        local: current.local,
        stock: Number(stock.Stock),
        minimum: stock.Stock_Minimo,
      };
      await writeAudit(
        connection,
        actorId,
        "stock",
        delta > 0 ? "ingreso" : "egreso",
        stock.Id,
        before,
        {
          ...before,
          stock: amount,
          quantity: Math.abs(delta),
          reason: `Corrección de remito ${remitoId}: ${reason}`,
          requestId,
        },
      );
    }
    if (!cancel) {
      for (const line of next.items as SaleLine[])
        await connection.execute(
          "UPDATE Detalle_Remito SET Cantidad=?,Total_Descuento=? WHERE Id_Remito=? AND Id_Producto=?",
          [
            line.quantity,
            line.totalDiscount ?? "0.00",
            remitoId,
            line.productId,
          ],
        );
      await connection.execute(
        "UPDATE Remito SET Monto_Total=?,Descuento_Total=?,`Observación`=? WHERE Id=?",
        [
          next.amount,
          amountString(
            (next.items as SaleLine[]).reduce(
              (sum, line) => sum + cents(line.totalDiscount ?? "0.00"),
              0n,
            ),
          ),
          next.note,
          remitoId,
        ],
      );
    }
  }
}
