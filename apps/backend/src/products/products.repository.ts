import { stockControl } from "../settings/stock-policy.js";
// #==========# MODELO ORIGINAL, SQL PARAMETRIZADO Y TRANSACCIONES #==========#
import {
  BadRequestException,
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
import { DatabaseService } from "../database/database.service.js";
import { ROLE_CODES } from "../auth/roles.js";
import type { catalogQuery, ProductInput } from "./products.validation.js";
import { PRODUCT_ROLES } from "./products.validation.js";
import { writeAudit } from "../audit/audit.writer.js";
import type { auditQuery } from "../audit/audit.query.js";

const PRODUCT = `SELECT p.Id AS id,p.\`Código\` AS code,p.Nombre AS name,p.Id_Marca AS brandId,
 m.\`Descripción\` AS brand,p.Precio_Minorista AS retailPrice,p.Precio_Mayorista AS wholesalePrice,
 p.Precio_Compra AS purchasePrice,COALESCE(e.activo,0) AS active
 FROM Produto p JOIN Marca m ON m.Id=p.Id_Marca LEFT JOIN producto_estado e ON e.producto_id=p.Id`;
const STOCK = `SELECT s.Id AS id,s.Id_Producto AS productId,p.\`Código\` AS code,p.Nombre AS name,
 s.Stock AS stock,s.Stock_Minimo AS minimum,s.Local AS local,COALESCE(e.activo,0) AS active
 FROM Stock_Producto s JOIN Produto p ON p.Id=s.Id_Producto LEFT JOIN producto_estado e ON e.producto_id=p.Id`;
type CatalogQuery = ReturnType<typeof catalogQuery>;

@Injectable()
export class ProductsRepository {
  constructor(private readonly db: DatabaseService) {}

  async transaction<T>(
    actorId: string,
    action: (connection: PoolConnection) => Promise<T>,
  ) {
    const connection = await this.db.pool.getConnection();
    try {
      // Una espera por el producto no debe dejar una foto anterior de su estado o stock.
      // SET TRANSACTION aplica solo a esta transacción, no cambia el pool ni otras capas.
      await connection.query("SET TRANSACTION ISOLATION LEVEL READ COMMITTED");
      await connection.beginTransaction();
      // Actor primero, producto después: todos los cambios de este módulo usan el mismo orden.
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
      if (
        !roles[0] ||
        !PRODUCT_ROLES.includes(ROLE_CODES[roles[0].description])
      )
        throw new ForbiddenException(
          "Tu cuenta ya no puede administrar productos y stock.",
        );
      const result = await action(connection);
      await connection.commit();
      return result;
    } catch (error) {
      await connection.rollback();
      const code = (error as { code?: string }).code;
      if (code === "ER_DUP_ENTRY")
        throw new ConflictException("El código de producto ya existe.");
      if (["ER_LOCK_DEADLOCK", "ER_LOCK_WAIT_TIMEOUT"].includes(code ?? ""))
        throw new ConflictException(
          "Otra operación está modificando estos datos. Volvé a intentar.",
        );
      throw error;
    } finally {
      connection.release();
    }
  }

  async brands(search: string, page: number, pageSize: number) {
    const where = search ? " WHERE LOCATE(?,`Descripción`)>0" : "",
      params = search ? [search] : [];
    const [items] = await this.db.pool.query<RowDataPacket[]>(
      "SELECT Id AS id,`Descripción` AS description FROM Marca" +
        where +
        " ORDER BY Id DESC LIMIT ? OFFSET ?",
      [...params, pageSize, (page - 1) * pageSize],
    );
    const [count] = await this.db.pool.query<RowDataPacket[]>(
      "SELECT COUNT(*) AS total FROM Marca" + where,
      params,
    );
    return { items, total: Number(count[0].total), page, pageSize };
  }
  async brand(connection: PoolConnection, id: number) {
    const [rows] = await connection.execute<RowDataPacket[]>(
      "SELECT Id AS id,`Descripción` AS description FROM Marca WHERE Id=?",
      [id],
    );
    if (!rows.length) throw new NotFoundException("No se encontró la marca.");
    return rows[0];
  }
  async saveBrand(
    connection: PoolConnection,
    actorId: string,
    description: string,
    id?: number,
  ) {
    let before: RowDataPacket | undefined;
    if (id !== undefined) {
      const [locked] = await connection.execute<RowDataPacket[]>(
        "SELECT Id AS id,`Descripción` AS description FROM Marca WHERE Id=? FOR UPDATE",
        [id],
      );
      if (!locked.length)
        throw new NotFoundException("No se encontró la marca.");
      before = locked[0];
      await connection.execute("UPDATE Marca SET `Descripción`=? WHERE Id=?", [
        description,
        id,
      ]);
    } else {
      const [result] = await connection.execute<ResultSetHeader>(
        "INSERT INTO Marca (`Descripción`) VALUES (?)",
        [description],
      );
      id = result.insertId;
    }
    const after = { id, description };
    await writeAudit(
      connection,
      actorId,
      "marcas",
      before ? "editar" : "crear",
      id,
      before,
      after,
    );
    return after;
  }

  async products(query: CatalogQuery) {
    const conditions: string[] = [],
      params: (string | number)[] = [];
    if (query.search) {
      conditions.push("(LOCATE(?,p.`Código`)>0 OR LOCATE(?,p.Nombre)>0)");
      params.push(query.search, query.search);
    }
    if (query.brand) {
      conditions.push("LOCATE(?,m.`Descripción`)>0");
      params.push(query.brand);
    }
    if (query.brandId !== undefined) {
      conditions.push("p.Id_Marca=?");
      params.push(query.brandId);
    }
    if (query.active !== "all") {
      conditions.push("COALESCE(e.activo,0)=?");
      params.push(query.active === "true" ? 1 : 0);
    }
    const where = conditions.length ? " WHERE " + conditions.join(" AND ") : "";
    const [rows] = await this.db.pool.query<RowDataPacket[]>(
      PRODUCT + where + " ORDER BY p.Id DESC LIMIT ? OFFSET ?",
      [...params, query.pageSize, (query.page - 1) * query.pageSize],
    );
    const [count] = await this.db.pool.query<RowDataPacket[]>(
      "SELECT COUNT(*) AS total FROM Produto p JOIN Marca m ON m.Id=p.Id_Marca LEFT JOIN producto_estado e ON e.producto_id=p.Id" +
        where,
      params,
    );
    return {
      items: rows.map((row) => ({ ...row, active: Boolean(row.active) })),
      total: Number(count[0].total),
      page: query.page,
      pageSize: query.pageSize,
    };
  }
  async product(id: number, connection?: PoolConnection, lock = false) {
    if (lock) {
      const [rows] = await connection!.execute<RowDataPacket[]>(
        "SELECT Id FROM Produto WHERE Id=? FOR UPDATE",
        [id],
      );
      if (!rows.length)
        throw new NotFoundException("No se encontró el producto.");
    }
    const [rows] = await (connection ?? this.db.pool).execute<RowDataPacket[]>(
      PRODUCT + " WHERE p.Id=?",
      [id],
    );
    if (!rows.length)
      throw new NotFoundException("No se encontró el producto.");
    return { ...rows[0], active: Boolean(rows[0].active) } as RowDataPacket & {
      id: number;
      active: boolean;
    };
  }
  async saveProduct(
    connection: PoolConnection,
    actorId: string,
    input: ProductInput,
    locals: number[],
    id?: number,
  ) {
    const before =
      id === undefined ? undefined : await this.product(id, connection, true);
    await this.brand(connection, input.brandId);
    const values = [
      input.code,
      input.name,
      input.brandId,
      input.retailPrice,
      input.wholesalePrice,
      input.purchasePrice,
    ];
    if (id === undefined) {
      const [result] = await connection.execute<ResultSetHeader>(
        "INSERT INTO Produto (`Código`,Nombre,Id_Marca,Precio_Minorista,Precio_Mayorista,Precio_Compra) VALUES (?,?,?,?,?,?)",
        values,
      );
      id = result.insertId;
      await connection.execute(
        "INSERT INTO producto_estado(producto_id) VALUES (?)",
        [id],
      );
      for (const local of locals)
        await connection.execute(
          "INSERT INTO Stock_Producto(Id_Producto,Stock,Stock_Minimo,Local) VALUES (?,0,0,?)",
          [id, local],
        );
    } else {
      await connection.execute(
        "UPDATE Produto SET `Código`=?,Nombre=?,Id_Marca=?,Precio_Minorista=?,Precio_Mayorista=?,Precio_Compra=? WHERE Id=?",
        [...values, id],
      );
    }
    const after = await this.product(id, connection);
    await writeAudit(
      connection,
      actorId,
      "productos",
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
    const enabled = await stockControl(connection);
    const before = await this.product(id, connection, true);
    if (!active && enabled) {
      const [rows] = await connection.execute<RowDataPacket[]>(
        "SELECT Id FROM Stock_Producto WHERE Id_Producto=? AND Stock>0 LIMIT 1",
        [id],
      );
      if (rows.length)
        throw new ConflictException(
          "No se puede dar de baja un producto con existencias en algún local.",
        );
    }
    await connection.execute(
      "UPDATE producto_estado SET activo=? WHERE producto_id=?",
      [active ? 1 : 0, id],
    );
    const after = await this.product(id, connection);
    if (before.active !== active)
      await writeAudit(
        connection,
        actorId,
        "productos",
        active ? "activar" : "desactivar",
        id,
        before,
        after,
      );
    return after;
  }

  async stocks(query: CatalogQuery) {
    const conditions: string[] = [],
      params: (string | number)[] = [];
    if (query.search) {
      conditions.push("(LOCATE(?,p.`Código`)>0 OR LOCATE(?,p.Nombre)>0)");
      params.push(query.search, query.search);
    }
    if (query.local !== undefined) {
      conditions.push("s.Local=?");
      params.push(query.local);
    }
    if (query.active !== "all") {
      conditions.push("COALESCE(e.activo,0)=?");
      params.push(query.active === "true" ? 1 : 0);
    }
    if (query.level === "out") conditions.push("s.Stock=0");
    if (query.level === "low") conditions.push("s.Stock<s.Stock_Minimo");
    const where = conditions.length ? " WHERE " + conditions.join(" AND ") : "";
    const [rows] = await this.db.pool.query<RowDataPacket[]>(
      STOCK + where + " ORDER BY p.Id DESC,s.Local ASC LIMIT ? OFFSET ?",
      [...params, query.pageSize, (query.page - 1) * query.pageSize],
    );
    const [count] = await this.db.pool.query<RowDataPacket[]>(
      "SELECT COUNT(*) AS total FROM Stock_Producto s JOIN Produto p ON p.Id=s.Id_Producto LEFT JOIN producto_estado e ON e.producto_id=p.Id" +
        where,
      params,
    );
    return {
      items: rows.map((row) => ({ ...row, active: Boolean(row.active) })),
      total: Number(count[0].total),
      page: query.page,
      pageSize: query.pageSize,
    };
  }
  async stock(connection: PoolConnection, productId: number, local: number) {
    await connection.execute(
      "INSERT INTO Stock_Producto(Id_Producto,Stock,Stock_Minimo,Local) VALUES (?,0,0,?) ON DUPLICATE KEY UPDATE Id=Id",
      [productId, local],
    );
    const [rows] = await connection.execute<RowDataPacket[]>(
      STOCK + " WHERE s.Id_Producto=? AND s.Local=? FOR UPDATE",
      [productId, local],
    );
    rows[0].active = Boolean(rows[0].active);
    return rows[0];
  }
  async stockById(id: number) {
    const [rows] = await this.db.pool.execute<RowDataPacket[]>(
      "SELECT Id_Producto AS productId,Local AS local FROM Stock_Producto WHERE Id=?",
      [id],
    );
    if (!rows.length) throw new NotFoundException("No se encontró el stock.");
    return rows[0];
  }
  async minimum(
    connection: PoolConnection,
    actorId: string,
    productId: number,
    local: number,
    minimum: number,
  ) {
    if (!(await stockControl(connection)))
      throw new ConflictException(
        "El control de stock está desactivado. Activá el control para modificar existencias o mínimos.",
      );
    await this.product(productId, connection, true);
    const before = await this.stock(connection, productId, local);
    await connection.execute(
      "UPDATE Stock_Producto SET Stock_Minimo=? WHERE Id=?",
      [minimum, before.id],
    );
    const after = { ...before, minimum };
    await writeAudit(
      connection,
      actorId,
      "stock",
      "editar",
      before.id,
      before,
      after,
    );
    return after;
  }
  async move(
    connection: PoolConnection,
    actorId: string,
    input: {
      productId: number;
      local: number;
      type: "ingreso" | "egreso";
      quantity: number;
      reason: string;
      requestId: string;
    },
  ) {
    // La fila del actor está bloqueada: dos reintentos suyos no pueden duplicar el movimiento.
    const [old] = await connection.execute<RowDataPacket[]>(
      "SELECT registro_id,accion,detalle FROM auditoria_eventos WHERE actor_id=? AND modulo='stock' AND JSON_UNQUOTE(JSON_EXTRACT(detalle,'$.after.requestId'))=? LIMIT 1",
      [actorId, input.requestId],
    );
    if (old.length) {
      const event =
        typeof old[0].detalle === "string"
          ? JSON.parse(old[0].detalle)
          : old[0].detalle;
      const result = event.after;
      if (
        old[0].accion !== input.type ||
        result.productId !== input.productId ||
        result.local !== input.local ||
        result.quantity !== input.quantity ||
        result.reason !== input.reason
      )
        throw new ConflictException(
          "El identificador de operación ya se usó con otros datos.",
        );
      return { ...result, id: old[0].registro_id, replayed: true };
    }
    if (!(await stockControl(connection)))
      throw new ConflictException(
        "El control de stock está desactivado. No se registró ningún movimiento.",
      );
    const product = await this.product(input.productId, connection, true);
    if (!product.active)
      throw new ConflictException(
        "Reactivá el producto antes de registrar movimientos.",
      );
    const before = await this.stock(connection, input.productId, input.local);
    const next =
      Number(before.stock) +
      (input.type === "ingreso" ? input.quantity : -input.quantity);
    if (next < 0)
      throw new ConflictException("No hay stock suficiente para ese egreso.");
    if (next > 2147483647)
      throw new BadRequestException("El saldo supera el rango INT del modelo.");
    await connection.execute("UPDATE Stock_Producto SET Stock=? WHERE Id=?", [
      next,
      before.id,
    ]);
    const after = {
      ...before,
      stock: next,
      quantity: input.quantity,
      reason: input.reason,
      requestId: input.requestId,
    };
    await writeAudit(
      connection,
      actorId,
      "stock",
      input.type,
      before.id,
      before,
      after,
    );
    return { ...after, replayed: false };
  }
  async movements(q: ReturnType<typeof auditQuery>, local?: number) {
    const conditions = ["modulo='stock'"],
      params: (string | number)[] = [];
    if (q.from !== undefined) {
      conditions.push("fecha_ms>=?");
      params.push(q.from);
    }
    if (q.to !== undefined) {
      conditions.push("fecha_ms<?");
      params.push(q.to);
    }
    if (q.user) {
      conditions.push("LOCATE(?,actor_nombre)>0");
      params.push(q.user);
    }
    if (q.action) {
      conditions.push("accion=?");
      params.push(q.action);
    }
    if (q.search) {
      conditions.push(
        "(LOCATE(?,JSON_UNQUOTE(JSON_EXTRACT(detalle,'$.after.code')))>0 OR LOCATE(?,JSON_UNQUOTE(JSON_EXTRACT(detalle,'$.after.name')))>0)",
      );
      params.push(q.search, q.search);
    }
    if (local !== undefined) {
      conditions.push("JSON_EXTRACT(detalle,'$.after.local')=?");
      params.push(local);
    }
    const where = " WHERE " + conditions.join(" AND ");
    const [items] = await this.db.pool.query<RowDataPacket[]>(
      "SELECT id,fecha_ms AS occurredAtMs,actor_nombre AS actorName,accion AS action,registro_id AS recordId,detalle FROM auditoria_eventos" +
        where +
        " ORDER BY fecha_ms DESC,id DESC LIMIT ? OFFSET ?",
      [...params, q.pageSize, (q.page - 1) * q.pageSize],
    );
    const [count] = await this.db.pool.query<RowDataPacket[]>(
      "SELECT COUNT(*) AS total FROM auditoria_eventos" + where,
      params,
    );
    return {
      items: items.map((row) => ({
        id: row.id,
        occurredAt: new Date(Number(row.occurredAtMs)).toISOString(),
        actorName: row.actorName,
        action: row.action,
        recordId: row.recordId,
        detail:
          typeof row.detalle === "string"
            ? JSON.parse(row.detalle)
            : row.detalle,
      })),
      total: Number(count[0].total),
      page: q.page,
      pageSize: q.pageSize,
    };
  }
}
