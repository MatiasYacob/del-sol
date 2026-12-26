// #==========# UNA FOTO CONSISTENTE Y DE SOLO LECTURA POR REPORTE #==========#
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
} from "@nestjs/common";
import type { PoolConnection, RowDataPacket } from "mysql2/promise";
import { DatabaseService } from "../database/database.service.js";
import { ProductsConfig } from "../products/products.config.js";
import { ROLE_CODES } from "../auth/roles.js";
import {
  CLIENT_REPORT_SQL,
  normalizeReportClient,
} from "../clients/clients.repository.js";
import { PURCHASE_REPORT_SQL } from "../purchases/purchases.repository.js";
import {
  supplierCents,
  supplierAmount,
  supplierToday,
} from "../suppliers/suppliers.validation.js";
import { SALES_SQL, PRODUCT_EVENTS_SQL } from "./reports.sql.js";
import { reportCharts } from "./reports.charts.js";
import { REPORT_ROLES, argentinaBounds } from "./reports.validation.js";
import type { ReportKind, ReportQuery } from "./reports.validation.js";
import type { ReportData, ReportColumn, ReportRow } from "./reports.types.js";
export const MAX_REPORT_ROWS = 20000;
const col = (
  key: string,
  label: string,
  type: ReportColumn["type"] = "text",
): ReportColumn => ({ key, label, type });
const stateLabels: Record<string, string> = {
  pending: "Pendiente",
  partial: "Parcial",
  received: "Recibida",
  cancelled: "Anulada",
};
const day = (ms: number) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Argentina/Buenos_Aires",
  }).format(new Date(ms));
@Injectable()
export class ReportsRepository {
  constructor(
    private readonly db: DatabaseService,
    private readonly config: ProductsConfig,
  ) {}
  async report(
    actor: string,
    kind: ReportKind,
    q: ReportQuery,
  ): Promise<ReportData> {
    const c = await this.db.pool.getConnection();
    try {
      await c.query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ");
      await c.query("START TRANSACTION WITH CONSISTENT SNAPSHOT, READ ONLY");
      const [actors] = await c.execute<RowDataPacket[]>(
        "SELECT s.activo,r.Descripción AS role FROM Usuario u JOIN usuario_seguridad s ON s.usuario_id=u.Id JOIN Rol r ON r.Id=u.Id_Rol WHERE u.Id=?",
        [actor],
      );
      const role = ROLE_CODES[actors[0]?.role];
      if (!actors[0]?.activo || !REPORT_ROLES.includes(role))
        throw new ForbiddenException("Tu cuenta no puede consultar reportes.");
      if (
        ["deudas-proveedores", "compras"].includes(kind) &&
        role === "administrativo_ventas"
      )
        throw new ForbiddenException(
          "Este reporte requiere Administrador o Administrativo general.",
        );
      if (q.local !== null && !this.config.locals.includes(q.local))
        throw new BadRequestException("Local no habilitado.");
      const now = Date.now(),
        result = await this.read(c, kind, q, now);
      await c.commit();
      const total = result.items.length;
      return {
        ...result,
        kind,
        asOf: new Date(now).toISOString(),
        filters: q,
        total,
        charts: reportCharts(kind, result.items),
        items: q.all
          ? result.items
          : result.items.slice((q.page - 1) * q.pageSize, q.page * q.pageSize),
        page: q.page,
        pageSize: q.pageSize,
      };
    } catch (e) {
      await c.rollback();
      throw e;
    } finally {
      c.release();
    }
  }
  private async rows(
    c: PoolConnection,
    sql: string,
    params: (string | number)[] = [],
  ) {
    const [rows] = await c.query<RowDataPacket[]>(
      sql + " LIMIT " + (MAX_REPORT_ROWS + 1),
      params,
    );
    if (rows.length > MAX_REPORT_ROWS)
      throw new BadRequestException(
        "El reporte supera 20.000 filas. Acotá la búsqueda o el período; no se exportaron resultados incompletos.",
      );
    return rows;
  }
  private eventWhere(q: ReportQuery, alias = "e") {
    const conditions: string[] = [],
      params: (string | number)[] = [];
    const bounds = argentinaBounds(q.from, q.to);
    if (bounds.from !== null) {
      conditions.push(`${alias}.eventMs>=?`);
      params.push(bounds.from);
    }
    if (bounds.to !== null) {
      conditions.push(`${alias}.eventMs<?`);
      params.push(bounds.to);
    }
    if (q.local !== null) {
      conditions.push(`${alias}.local=?`);
      params.push(q.local);
    }
    if (q.mode !== "all") {
      conditions.push(`${alias}.mode=?`);
      params.push(q.mode);
    }
    return { conditions, params };
  }
  private async read(
    c: PoolConnection,
    kind: ReportKind,
    q: ReportQuery,
    now: number,
  ): Promise<
    Pick<ReportData, "title" | "basis" | "columns" | "items" | "summary">
  > {
    let title = "",
      basis = "",
      columns: ReportColumn[] = [],
      items: ReportRow[] = [];
    const summary: ReportData["summary"] = [],
      sum = (
        key: string,
        label: string,
        type: "money" | "integer" = "money",
      ) => {
        const value = items.reduce(
          (n, r) =>
            n +
            (type === "money"
              ? supplierCents(String(r[key] ?? "0.00"))
              : BigInt(String(r[key] ?? 0))),
          0n,
        );
        summary.push({
          label,
          value: type === "money" ? supplierAmount(value) : String(value),
          type,
        });
      };
    if (kind === "ventas") {
      title = "Ventas y devoluciones";
      basis =
        "Documentos vigentes por fecha de operación; las devoluciones se incluyen por su propia fecha. Las correcciones actuales pueden cambiar documentos anteriores. No representa un cierre histórico ni ganancias.";
      const { conditions, params } = this.eventWhere(q);
      if (q.search) {
        conditions.push("(LOCATE(?,e.recipient)>0 OR LOCATE(?,e.number)>0)");
        params.push(q.search, q.search);
      }
      const raw = await this.rows(
        c,
        "SELECT e.* FROM (" +
          SALES_SQL +
          ") e" +
          (conditions.length ? " WHERE " + conditions.join(" AND ") : "") +
          " ORDER BY e.eventMs DESC,e.sourceId DESC",
        params,
      );
      items = raw.map((r) => ({
        sourceId: Number(r.sourceId),
        sourceKind: r.movement === "return" ? "credit" : r.mode,
        document: r.document,
        number: r.number,
        date: day(Number(r.eventMs)),
        recipient: r.recipient,
        local: Number(r.local),
        sales: r.movement === "sale" ? String(r.amount) : "0.00",
        returns: r.movement === "return" ? String(r.amount) : "0.00",
        discount: String(r.discount),
        net: supplierAmount(
          supplierCents(String(r.amount)) *
            (r.movement === "return" ? -1n : 1n),
        ),
      }));
      columns = [
        col("document", "Actividad"),
        col("number", "Comprobante"),
        col("date", "Fecha", "date"),
        col("recipient", "Cliente"),
        col("local", "Local", "integer"),
        col("sales", "Ventas", "money"),
        col("returns", "Devoluciones", "money"),
        col("discount", "Bonificaciones", "money"),
        col("net", "Importe neto", "money"),
      ];
      sum("sales", "Ventas");
      sum("returns", "Devoluciones");
      sum("discount", "Bonificaciones incluidas");
      sum("net", "Neto del período");
    } else if (kind === "productos") {
      title =
        q.ranking === "none"
          ? "Productos sin ventas"
          : q.ranking === "bottom"
            ? "Productos con menos ventas"
            : "Productos más vendidos";
      basis =
        "Unidades vendidas y devueltas según sus fechas, con documentos vigentes. Neto = vendidas menos devueltas; puede ser negativo. Sin ventas significa cero unidades vendidas, aunque existan devoluciones.";
      const { conditions, params } = this.eventWhere(q);
      const grouped =
        "SELECT e.productId,SUM(e.sold) AS sold,SUM(e.returned) AS returned FROM (" +
        PRODUCT_EVENTS_SQL +
        ") e" +
        (conditions.length ? " WHERE " + conditions.join(" AND ") : "") +
        " GROUP BY e.productId";
      const where = q.search
        ? " WHERE LOCATE(?,p.Código)>0 OR LOCATE(?,p.Nombre)>0"
        : "";
      if (q.search) params.push(q.search, q.search);
      let raw = await this.rows(
        c,
        "SELECT p.Id AS productId,p.Código AS code,p.Nombre AS name,COALESCE(a.sold,0) AS sold,COALESCE(a.returned,0) AS returned,COALESCE(a.sold,0)-COALESCE(a.returned,0) AS net FROM Produto p LEFT JOIN (" +
          grouped +
          ") a ON a.productId=p.Id" +
          where +
          " ORDER BY p.Id",
        params,
      );
      if (q.ranking === "none")
        raw = raw.filter((r) => BigInt(String(r.sold)) === 0n);
      else raw = raw.filter((r) => BigInt(String(r.sold)) > 0n);
      raw.sort((a, b) => {
        const x = BigInt(String(a.net)),
          y = BigInt(String(b.net));
        return x === y
          ? Number(a.productId) - Number(b.productId)
          : (x > y ? 1 : -1) * (q.ranking === "top" ? -1 : 1);
      });
      items = raw.map((r) => ({
        productId: Number(r.productId),
        code: r.code,
        name: r.name,
        sold: String(r.sold),
        returned: String(r.returned),
        net: String(r.net),
      }));
      columns = [
        col("code", "Código"),
        col("name", "Producto"),
        col("sold", "Unidades vendidas", "integer"),
        col("returned", "Unidades devueltas", "integer"),
        col("net", "Unidades netas", "integer"),
      ];
      sum("sold", "Unidades vendidas", "integer");
      sum("returned", "Unidades devueltas", "integer");
      sum("net", "Unidades netas", "integer");
    } else if (kind === "deudas-clientes") {
      title = "Deudas actuales de clientes";
      basis =
        "Saldo actual y vencimiento FIFO de más de 30 días. No es un saldo reconstruido a una fecha pasada; incluye clientes dados de baja que conserven deuda.";
      const where: string[] = [],
        params: (string | number)[] = [];
      if (q.search) {
        where.push(
          "(LOCATE(?,c.Nombre)>0 OR LOCATE(?,CAST(c.CUIT AS CHAR))>0)",
        );
        params.push(q.search, q.search);
      }
      if (q.zone) {
        where.push("LOCATE(?,z.Descripción)>0");
        params.push(q.zone);
      }
      const raw = await this.rows(
        c,
        CLIENT_REPORT_SQL +
          (where.length ? " WHERE " + where.join(" AND ") : "") +
          " ORDER BY c.Nombre,c.id",
        params,
      );
      items = raw
        .map((r) => normalizeReportClient(r, now))
        .filter(
          (r) =>
            q.state === "all" ||
            (q.state === "overdue" && r.overdue) ||
            (q.state === "pending" && supplierCents(r.balance) > 0n) ||
            (q.state === "clear" && supplierCents(r.balance) === 0n),
        )
        .map((r) => ({
          clientId: r.id,
          name: r.name,
          zone: r.zone,
          active: r.active ? "Activo" : "Dado de baja",
          balance: r.balance,
          overdue: r.overdueBalance,
          nextAmount: r.nextDueAmount ?? "0.00",
          nextDue: r.nextDueAt ? day(Date.parse(r.nextDueAt)) : null,
          days: r.daysUntilNextDue,
        }));
      columns = [
        col("name", "Cliente"),
        col("zone", "Zona"),
        col("active", "Estado"),
        col("balance", "Saldo actual", "money"),
        col("overdue", "Saldo vencido", "money"),
        col("nextAmount", "Próximo monto", "money"),
        col("nextDue", "Próximo vencimiento", "date"),
        col("days", "Días restantes", "integer"),
      ];
      sum("balance", "Deuda actual");
      sum("overdue", "Deuda vencida");
    } else if (kind === "deudas-proveedores") {
      title = "Deudas actuales a proveedores";
      basis =
        "Saldo actual con el proveedor y facturas impagas vencidas antes de hoy. Deuda y crédito a favor se muestran separados; no es un corte histórico.";
      const pending =
        "f.Monto-COALESCE((SELECT SUM(ap.Monto) FROM Aplicacion_Cuenta_Proveedor ap WHERE ap.Id_Factura=f.Id),0.00)";
      const params: (string | number)[] = [day(now)];
      const where = q.search
        ? " WHERE LOCATE(?,p.Razon_Social)>0 OR LOCATE(?,CAST(p.CUIT AS CHAR))>0"
        : "";
      if (q.search) params.push(q.search, q.search);
      const raw = await this.rows(
        c,
        `SELECT p.Id AS supplierId,p.Razon_Social AS name,COALESCE(a.Monto_total,0.00) AS balance,COALESCE((SELECT SUM(GREATEST(0,${pending})) FROM Factura f WHERE f.Id_Proveedor=p.Id AND f.Fecha_Vencimiento<?),0.00) AS overdue FROM Proveedor p JOIN Cuenta_Con_Proveedor a ON a.Id_Proveedor=p.Id` +
          where +
          " ORDER BY p.Razon_Social,p.Id",
        params,
      );
      items = raw
        .map((r) => {
          const b = supplierCents(String(r.balance));
          return {
            supplierId: Number(r.supplierId),
            name: r.name,
            balance: String(r.balance),
            debt: supplierAmount(b > 0n ? b : 0n),
            credit: supplierAmount(b < 0n ? -b : 0n),
            overdue: String(r.overdue),
          };
        })
        .filter(
          (r) =>
            q.state === "all" ||
            (q.state === "pending" && supplierCents(r.debt) > 0n) ||
            (q.state === "credit" && supplierCents(r.credit) > 0n) ||
            (q.state === "overdue" && supplierCents(r.overdue) > 0n) ||
            (q.state === "clear" && supplierCents(r.balance) === 0n),
        );
      columns = [
        col("name", "Proveedor"),
        col("debt", "Deuda actual", "money"),
        col("overdue", "Deuda vencida", "money"),
        col("credit", "Saldo a favor", "money"),
        col("balance", "Saldo firmado", "money"),
      ];
      sum("debt", "Deuda actual");
      sum("overdue", "Deuda vencida");
      sum("credit", "Saldo a favor");
    } else if (kind === "stock") {
      title = "Existencias registradas actuales";
      basis =
        "Stock y mínimos registrados actualmente por producto y local. No es una reconstrucción histórica ni una valorización. Los productos sin fila en un local habilitado se muestran con cero.";
      const localSql = this.config.locals
          .map(() => "SELECT ? AS local")
          .join(" UNION ALL "),
        params: (string | number)[] = [...this.config.locals],
        where: string[] = [];
      if (q.local !== null) {
        where.push("l.local=?");
        params.push(q.local);
      }
      if (q.search) {
        where.push("(LOCATE(?,p.Código)>0 OR LOCATE(?,p.Nombre)>0)");
        params.push(q.search, q.search);
      }
      const raw = await this.rows(
        c,
        `SELECT p.Id AS productId,p.Código AS code,p.Nombre AS name,l.local,COALESCE(e.activo,0) AS active,COALESCE(s.Stock,0) AS quantity,COALESCE(s.Stock_Minimo,0) AS minimum FROM Produto p CROSS JOIN (${localSql}) l LEFT JOIN Stock_Producto s ON s.Id_Producto=p.Id AND s.Local=l.local LEFT JOIN producto_estado e ON e.producto_id=p.Id` +
          (where.length ? " WHERE " + where.join(" AND ") : "") +
          " ORDER BY p.Código,l.local",
        params,
      );
      items = raw
        .map((r) => ({
          productId: Number(r.productId),
          code: r.code,
          name: r.name,
          local: Number(r.local),
          quantity: Number(r.quantity),
          minimum: Number(r.minimum),
          active: r.active ? "Activo" : "Dado de baja",
          level:
            Number(r.quantity) === 0
              ? "Agotado"
              : Number(r.quantity) < Number(r.minimum)
                ? "Bajo mínimo"
                : "Disponible",
        }))
        .filter(
          (r) =>
            q.state === "all" ||
            (q.state === "out" && r.level === "Agotado") ||
            (q.state === "low" && Number(r.quantity) < Number(r.minimum)) ||
            (q.state === "ok" && r.level === "Disponible"),
        );
      columns = [
        col("code", "Código"),
        col("name", "Producto"),
        col("local", "Local", "integer"),
        col("active", "Estado"),
        col("quantity", "Existencias", "integer"),
        col("minimum", "Mínimo", "integer"),
        col("level", "Nivel"),
      ];
      sum("quantity", "Unidades registradas", "integer");
    } else {
      title = "Seguimiento de órdenes de compra";
      basis =
        "Pedidos por fecha de orden y cantidades recibidas acumuladas hasta ahora. No son compras monetarias ni recepciones limitadas al período. Una orden puede tener recepciones en varios locales.";
      const params: (string | number)[] = [],
        where: string[] = [];
      if (q.search) {
        where.push("(LOCATE(?,o.Numero)>0 OR LOCATE(?,p.Razon_Social)>0)");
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
      const raw = await this.rows(
        c,
        "SELECT * FROM (" +
          PURCHASE_REPORT_SQL +
          (where.length ? " WHERE " + where.join(" AND ") : "") +
          ") orders" +
          (q.state !== "all" ? " WHERE state=?" : "") +
          " ORDER BY id DESC",
        q.state !== "all" ? [...params, q.state] : params,
      );
      items = raw.map((r) => ({
        orderId: Number(r.id),
        number: String(r.number),
        supplier: r.supplierName,
        date: r.date,
        state: stateLabels[r.state],
        ordered: String(r.ordered ?? 0),
        received: String(r.received ?? 0),
        pending:
          r.state === "cancelled"
            ? "0"
            : String(
                BigInt(String(r.ordered ?? 0)) -
                  BigInt(String(r.received ?? 0)),
              ),
      }));
      columns = [
        col("number", "Orden"),
        col("supplier", "Proveedor"),
        col("date", "Fecha del pedido", "date"),
        col("state", "Estado"),
        col("ordered", "Unidades pedidas", "integer"),
        col("received", "Unidades recibidas", "integer"),
        col("pending", "Unidades pendientes", "integer"),
      ];
      sum("ordered", "Unidades pedidas", "integer");
      sum("received", "Unidades recibidas", "integer");
      sum("pending", "Unidades pendientes", "integer");
    }
    summary.unshift({
      label: "Registros filtrados",
      value: String(items.length),
      type: "integer",
    });
    return { title, basis, columns, items, summary };
  }
}
