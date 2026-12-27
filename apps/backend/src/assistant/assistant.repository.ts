// #==========# REUTILIZAR CATÁLOGO, CLIENTES Y FIFO EN UNA FOTO DE SOLO LECTURA #==========#
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
} from "@nestjs/common";
import type { PoolConnection, RowDataPacket } from "mysql2/promise";
import { DatabaseService } from "../database/database.service.js";
import { ProductsRepository } from "../products/products.repository.js";
import { ProductsConfig } from "../products/products.config.js";
import { ClientsRepository } from "../clients/clients.repository.js";
import { ROLE_CODES } from "../auth/roles.js";
import { auditQuery } from "../audit/audit.query.js";
import { ASSISTANT_ROLES } from "./assistant.validation.js";
import type { AuthSession } from "../auth/auth.service.js";
import type {
  AssistantProduct,
  AssistantClient,
  AssistantAccount,
  SearchBy,
} from "./assistant.types.js";
@Injectable()
export class AssistantRepository {
  constructor(
    private readonly db: DatabaseService,
    private readonly products: ProductsRepository,
    private readonly clients: ClientsRepository,
    private readonly config: ProductsConfig,
  ) {}
  async read<T>(
    session: AuthSession,
    work: (connection: PoolConnection) => Promise<T>,
  ) {
    const c = await this.db.pool.getConnection();
    try {
      await c.query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ");
      await c.query("START TRANSACTION WITH CONSISTENT SNAPSHOT, READ ONLY");
      const [actors] = await c.execute<RowDataPacket[]>(
        "SELECT s.activo,r.Descripción AS role FROM Usuario u JOIN usuario_seguridad s ON s.usuario_id=u.Id JOIN Rol r ON r.Id=u.Id_Rol WHERE u.Id=?",
        [session.user.id],
      );
      if (
        !actors[0]?.activo ||
        !ASSISTANT_ROLES.includes(ROLE_CODES[actors[0]?.role])
      )
        throw new ForbiddenException(
          "Tu cuenta ya no puede usar el asistente.",
        );
      const value = await work(c);
      await c.commit();
      return value;
    } catch (e) {
      await c.rollback();
      throw e;
    } finally {
      c.release();
    }
  }
  async product(
    c: PoolConnection,
    code: string,
  ): Promise<AssistantProduct | null> {
    const [rows] = await c.execute<RowDataPacket[]>(
      "SELECT Id FROM Produto WHERE `Código`=? LIMIT 1",
      [code],
    );
    if (!rows[0]) return null;
    const p = await this.products.product(Number(rows[0].Id), c);
    return {
      id: Number(p.id),
      code: p.code,
      name: p.name,
      brand: p.brand,
      active: p.active,
      retailPrice: p.retailPrice === null ? null : String(p.retailPrice),
      wholesalePrice:
        p.wholesalePrice === null ? null : String(p.wholesalePrice),
    };
  }
  async stocks(c: PoolConnection, productId: number) {
    const [rows] = await c.execute<RowDataPacket[]>(
      "SELECT Local AS local,Stock AS stock,Stock_Minimo AS minimum FROM Stock_Producto WHERE Id_Producto=?",
      [productId],
    );
    return this.config.locals.map((local) => {
      const r = rows.find((r) => Number(r.local) === local);
      const stock = Number(r?.stock ?? 0),
        minimum = Number(r?.minimum ?? 0);
      return {
        local,
        stock,
        minimum,
        level: (stock === 0
          ? "Agotado"
          : stock < minimum
            ? "Bajo mínimo"
            : "Disponible") as "Agotado" | "Bajo mínimo" | "Disponible",
      };
    });
  }
  async findClients(
    c: PoolConnection,
    value: string,
    by: SearchBy,
    page: number,
  ) {
    const condition =
      by === "cuit" ? "CAST(c.CUIT AS CHAR)=?" : "LOCATE(?,c.Nombre)>0";
    const from =
      " FROM Cliente c JOIN Zona z ON z.Id=c.Id_Zona WHERE " + condition;
    const [n] = await c.execute<RowDataPacket[]>(
      "SELECT COUNT(*) AS total" + from,
      [value],
    );
    const total = Number(n[0].total),
      pageSize = 5;
    if (page > Math.max(1, Math.ceil(total / pageSize)))
      throw new BadRequestException(
        "Las coincidencias cambiaron. Volvé a buscar al cliente.",
      );
    const [rows] = await c.query<RowDataPacket[]>(
      "SELECT c.id,c.Nombre AS name,CAST(c.CUIT AS CHAR) AS cuit,z.Descripción AS zone,COALESCE(c.Estado,0) AS active" +
        from +
        " ORDER BY c.Nombre,c.id LIMIT ? OFFSET ?",
      [value, pageSize, (page - 1) * pageSize],
    );
    return {
      items: rows.map((r) => ({
        id: Number(r.id),
        name: String(r.name),
        cuit: r.cuit === null ? null : String(r.cuit),
        zone: String(r.zone),
        active: Boolean(r.active),
      })),
      total,
      page,
      pageSize,
    };
  }
  async client(
    c: PoolConnection,
    id: number,
  ): Promise<{ client: AssistantClient; account: AssistantAccount }> {
    const r = await this.clients.get(id, c);
    return {
      client: {
        id: Number(r.id),
        name: r.name,
        cuit: r.cuit === null ? null : String(r.cuit),
        address: r.address,
        phone: r.phone,
        email: r.email,
        zone: r.zone,
        active: r.active,
      },
      account: {
        balance: r.balance,
        overdueBalance: String(r.overdueBalance),
        nextDueAmount:
          r.nextDueAmount === null ? null : String(r.nextDueAmount),
        nextDueAt: r.nextDueAt,
        daysUntilNextDue: r.daysUntilNextDue,
      },
    };
  }
  async suggestions(
    c: PoolConnection,
    product: boolean,
    value: string,
    by?: SearchBy,
  ) {
    if (product) {
      const [rows] = await c.execute<RowDataPacket[]>(
        "SELECT p.Id AS id,p.`Código` AS code,p.Nombre AS name,COALESCE(e.activo,0) AS active FROM Produto p LEFT JOIN producto_estado e ON e.producto_id=p.Id WHERE LOCATE(?,p.`Código`)>0 OR LOCATE(?,p.Nombre)>0 ORDER BY p.Nombre,p.Id LIMIT 8",
        [value, value],
      );
      return rows.map((r) => ({
        id: Number(r.id),
        code: String(r.code),
        name: String(r.name),
        active: Boolean(r.active),
      }));
    }
    const condition =
      by === "cuit"
        ? "LOCATE(?,CAST(c.CUIT AS CHAR))>0"
        : "LOCATE(?,c.Nombre)>0";
    const [rows] = await c.execute<RowDataPacket[]>(
      "SELECT c.id,c.Nombre AS name,CAST(c.CUIT AS CHAR) AS cuit,z.`Descripción` AS zone,COALESCE(c.Estado,0) AS active FROM Cliente c JOIN Zona z ON z.Id=c.Id_Zona WHERE " +
        condition +
        " ORDER BY c.Nombre,c.id LIMIT 8",
      [value],
    );
    return rows.map((r) => ({
      id: Number(r.id),
      name: String(r.name),
      cuit: r.cuit === null ? null : String(r.cuit),
      zone: String(r.zone),
      active: Boolean(r.active),
    }));
  }
  async movements(c: PoolConnection, clientId: number, page: number) {
    const result = await this.clients.movements(
      clientId,
      auditQuery({ page, pageSize: 10 }),
      c,
    );
    return {
      ...result,
      items: result.items.map((r) => ({
        id: Number(r.id),
        occurredAt: r.occurredAt,
        action: r.action,
        amount:
          r.current?.amount == null
            ? null
            : String(r.cancelled ? "0.00" : r.current.amount),
        cancelled: r.cancelled,
        corrected: r.version > 0,
      })),
    };
  }
}
