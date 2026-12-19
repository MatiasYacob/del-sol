import { stockControl, rememberStock } from "../settings/stock-policy.js";
// #==========# REMITO + STOCK + CUENTA + AUDITORÍA: TODO O NADA #==========#
import {
  ConflictException,
  Injectable,
  NotFoundException,
  BadRequestException,
} from "@nestjs/common";
import type { RowDataPacket, ResultSetHeader } from "mysql2/promise";
import { DatabaseService } from "../database/database.service.js";
import { ClientsRepository } from "../clients/clients.repository.js";
import { ProductsConfig } from "../products/products.config.js";
import {
  cents,
  amountString,
  clientQuery,
} from "../clients/clients.validation.js";
import { writeAudit } from "../audit/audit.writer.js";
import { randomUUID } from "node:crypto";
import { lockTill } from "./cash.core.js";
import {
  lineAmounts,
  businessQuery,
  assertTotal,
} from "./commerce.validation.js";
import { saleInput } from "./sales.validation.js";

@Injectable()
export class SalesService {
  constructor(
    private readonly db: DatabaseService,
    private readonly clients: ClientsRepository,
    private readonly config: ProductsConfig,
  ) {}
  create(actorId: string, body: unknown) {
    const input = saleInput(body);
    if (!this.config.locals.includes(input.local))
      throw new BadRequestException("Local no habilitado.");
    return this.clients.transaction(actorId, async (connection, role) => {
      const [previous] = await connection.execute<RowDataPacket[]>(
        "SELECT solicitud,resultado FROM remito_operacion WHERE actor_id=? AND request_id=?",
        [actorId, input.requestId],
      );
      if (previous.length) {
        const parse = (value: unknown) =>
          typeof value === "string" ? JSON.parse(value) : value;
        if (
          JSON.stringify(saleInput(parse(previous[0].solicitud))) !==
          JSON.stringify(input)
        )
          throw new ConflictException(
            "Ese identificador ya se usó para otra venta.",
          );
        return { ...parse(previous[0].resultado), replayed: true };
      }
      const [financial] = await connection.execute<RowDataPacket[]>(
        "SELECT id FROM auditoria_eventos WHERE actor_id=? AND modulo IN ('pagos_clientes','cuentas_clientes','correcciones_clientes') AND JSON_UNQUOTE(JSON_EXTRACT(detalle,'$.after.requestId'))=? LIMIT 1",
        [actorId, input.requestId],
      );
      if (financial.length)
        throw new ConflictException(
          "Ese identificador ya se usó para una operación de cuenta.",
        );
      const stockControlled = await stockControl(connection);
      const client = await this.clients.get(input.clientId, connection, true);
      if (!client.active)
        throw new ConflictException("El cliente está dado de baja.");
      if (input.payments.length)
        await lockTill(connection, actorId, input.tillId, input.local);
      const items = [];
      let total = 0n,
        totalDiscount = 0n;
      // El orden por producto coincide con el orden usado en las demás escrituras de stock.
      for (const item of input.items) {
        const [products] = await connection.execute<RowDataPacket[]>(
          "SELECT p.Id,p.`Código` AS code,p.Nombre,p.Precio_Mayorista AS price,e.activo FROM Produto p JOIN producto_estado e ON e.producto_id=p.Id WHERE p.Id=? FOR UPDATE",
          [item.productId],
        );
        const product = products[0];
        if (!product)
          throw new NotFoundException("No se encontró uno de los productos.");
        if (
          !product.activo ||
          product.price === null ||
          cents(product.price) <= 0n
        )
          throw new ConflictException(
            "El producto está inactivo o no tiene precio mayorista positivo.",
          );
        const [stocks] = await connection.execute<RowDataPacket[]>(
          "SELECT Id,Stock,Stock_Minimo FROM Stock_Producto WHERE Id_Producto=? AND Local=? FOR UPDATE",
          [item.productId, input.local],
        );
        const stock = stocks[0];
        if (stockControlled && (!stock || stock.Stock < item.quantity))
          throw new ConflictException(
            `Stock insuficiente de ${product.Nombre} en el local elegido.`,
          );
        const amounts = lineAmounts(
          product.price,
          item.quantity,
          item.discount,
        );
        total += cents(amounts.total);
        totalDiscount += cents(amounts.totalDiscount);
        items.push({
          ...item,
          name: product.Nombre,
          code: product.code,
          unitPrice: product.price,
          ...amounts,
          stockId: stock?.Id ?? null,
          stockBefore: Number(stock?.Stock ?? 0),
          minimum: stock?.Stock_Minimo ?? 0,
        });
      }
      if (
        total > 9999999999999999999999n ||
        totalDiscount > 9999999999999999999999n ||
        total + cents(client.balance) > 9999999999999999999999n
      )
        throw new ConflictException(
          "El importe supera la capacidad de la cuenta.",
        );
      if (input.payments.length)
        assertTotal(input.payments, amountString(total));
      const now = Date.now();
      const date = new Date(now - 3 * 60 * 60 * 1000)
        .toISOString()
        .slice(0, 10);
      const [insert] = await connection.execute<ResultSetHeader>(
        "INSERT INTO Remito(Id_Cliente,Monto_Total,Descuento_Total,Fecha,`Observación`,Id_Usuario) VALUES (?,?,?,?,?,?)",
        [
          client.id,
          amountString(total),
          amountString(totalDiscount),
          date,
          input.note,
          actorId,
        ],
      );
      const id = insert.insertId;
      await connection.execute("UPDATE Remito SET Numero=? WHERE Id=?", [
        id,
        id,
      ]);
      for (const item of items) {
        await connection.execute(
          "INSERT INTO Detalle_Remito(Id_Remito,Id_Producto,Cantidad,Descuento,Total_Descuento) VALUES (?,?,?,?,?)",
          [
            id,
            item.productId,
            item.quantity,
            item.discount,
            item.totalDiscount,
          ],
        );
        if (stockControlled) {
          await connection.execute(
            "UPDATE Stock_Producto SET Stock=Stock-? WHERE Id=?",
            [item.quantity, item.stockId],
          );
          const before = {
            productId: item.productId,
            name: item.name,
            code: item.code,
            local: input.local,
            stock: item.stockBefore,
            minimum: item.minimum,
          };
          await writeAudit(
            connection,
            actorId,
            "stock",
            "egreso",
            item.stockId,
            before,
            {
              ...before,
              stock: item.stockBefore - item.quantity,
              quantity: item.quantity,
              reason: `Venta mayorista - Remito ${id}`,
              requestId: input.requestId,
            },
          );
        }
      }
      await rememberStock(connection, "wholesale", id, stockControlled);
      const balance = amountString(cents(client.balance) + total);
      await connection.execute("UPDATE Cuenta_Cte SET Saldo=? WHERE Id=?", [
        balance,
        client.accountId,
      ]);
      const result = {
        stockControlled,
        id,
        number: String(id),
        clientId: client.id,
        clientName: client.name,
        cuit: client.cuit,
        address: client.address,
        accountId: client.accountId,
        local: input.local,
        amount: amountString(total),
        discount: amountString(totalDiscount),
        balance,
        date,
        occurredAt: new Date(now).toISOString(),
        note: input.note,
        reference: `Remito ${id}`,
        operation: "venta",
        requestId: input.requestId,
        items: items.map(({ stockId, stockBefore, minimum, ...item }) => item),
      };
      await connection.execute(
        "INSERT INTO remito_operacion(remito_id,local,fecha_ms,actor_id,request_id,solicitud,resultado) VALUES (?,?,?,?,?,?,?)",
        [
          id,
          input.local,
          now,
          actorId,
          input.requestId,
          JSON.stringify(input),
          JSON.stringify(result),
        ],
      );
      await writeAudit(
        connection,
        actorId,
        "ventas",
        "crear",
        id,
        {
          clientId: client.id,
          accountId: client.accountId,
          balance: client.balance,
        },
        result,
      );
      if (input.payments.length) {
        for (const payment of input.payments) {
          const receipt = await this.clients.financial(
            connection,
            actorId,
            role,
            Number(client.id),
            {
              amount: payment.amount,
              method: payment.method,
              reference: payment.reference || `Remito ${id}`,
              note: `Cobro al registrar remito ${id}`,
              reason: "",
              tillId: input.tillId,
              requestId: randomUUID(),
            },
            true,
          );
          result.balance = receipt.balance;
        }
        await connection.execute(
          "UPDATE remito_operacion SET resultado=? WHERE remito_id=?",
          [JSON.stringify({ ...result, payments: input.payments }), id],
        );
      }
      return { ...result, replayed: false };
    });
  }
  async list(input: Record<string, unknown>) {
    const q = businessQuery(input);
    const conditions: string[] = [],
      params: (string | number)[] = [];
    if (q.search) {
      conditions.push(
        "(LOCATE(?,c.Nombre)>0 OR LOCATE(?,CAST(r.Numero AS CHAR))>0)",
      );
      params.push(q.search, q.search);
    }
    if (q.local !== undefined) {
      conditions.push("o.local=?");
      params.push(q.local);
    }
    if (q.user !== undefined) {
      conditions.push("r.Id_Usuario=?");
      params.push(q.user);
    }
    if (q.from !== undefined) {
      conditions.push("o.fecha_ms>=?");
      params.push(q.from);
    }
    if (q.to !== undefined) {
      conditions.push("o.fecha_ms<?");
      params.push(q.to);
    }
    const where = conditions.length ? " WHERE " + conditions.join(" AND ") : "";
    const from =
      " FROM Remito r JOIN Cliente c ON c.id=r.Id_Cliente JOIN remito_operacion o ON o.remito_id=r.Id LEFT JOIN movimiento_correccion k ON k.remito_id=r.Id";
    const [items] = await this.db.pool.query<RowDataPacket[]>(
      "SELECT r.Id AS id,CAST(r.Numero AS CHAR) AS number,c.Nombre AS clientName,r.Monto_Total AS amount,o.local,o.fecha_ms AS dateMs,COALESCE(k.anulado,0) AS cancelled" +
        from +
        where +
        " ORDER BY r.Id DESC LIMIT ? OFFSET ?",
      [...params, q.pageSize, (q.page - 1) * q.pageSize],
    );
    const [count] = await this.db.pool.query<RowDataPacket[]>(
      "SELECT COUNT(*) AS total" + from + where,
      params,
    );
    return {
      items: items.map((row) => ({
        ...row,
        occurredAt: new Date(Number(row.dateMs)).toISOString(),
      })),
      total: Number(count[0].total),
      page: q.page,
      pageSize: q.pageSize,
    };
  }
}
