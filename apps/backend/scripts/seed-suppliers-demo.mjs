import { applicationDatabase } from "./application-database.mjs";
// #==========# PROVEEDORES DEMO: OPERACIONES REALES, REINTENTOS Y DATOS FICTICIOS #==========#
// Ejecutar tras compilar: npm run seed:suppliers-demo -w @del-sol/backend
// No borra datos, no mueve stock y no restaura saldos modificados por el usuario.
import "reflect-metadata";
import { loadEnvFile } from "node:process";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import mysql from "mysql2/promise";
import { mysqlSecurity } from "./mysql-security.mjs";
import { SuppliersRepository } from "../dist/suppliers/suppliers.repository.js";
import {
  supplierInput,
  supplierFinancial,
} from "../dist/suppliers/suppliers.validation.js";
const MARKER = "DEMO proveedores v1";
const names = [
  "Lubricantes Horizonte",
  "Repuestos Del Litoral",
  "Envases Paraná",
  "Accesorios Ruta 12",
  "Distribuciones Costa",
  "Filtros San Martín",
];
// Fechas relativas al día de la primera carga, conservadas al reanudarla.
const scenarios = [
  [
    { kind: "invoice", amount: "185000.00", day: -65, due: -35 },
    { kind: "invoice", amount: "78000.00", day: -20, due: 10 },
    { kind: "payment", amount: "65000.00", day: -5, method: "transferencia" },
    { kind: "credit", amount: "20000.00", day: -2, invoice: 0 },
  ],
  [
    { kind: "invoice", amount: "95000.00", day: -50, due: -20 },
    { kind: "invoice", amount: "45000.00", day: -35, due: -5 },
    { kind: "payment", amount: "40000.00", day: -3, method: "cheque" },
    { kind: "credit", amount: "10000.00", day: -1, invoice: 1 },
  ],
  [
    { kind: "invoice", amount: "64000.00", day: -12, due: 18 },
    { kind: "payment", amount: "20000.00", day: -4, method: "efectivo" },
    { kind: "credit", amount: "4000.00", day: -2, invoice: 0 },
  ],
  [
    { kind: "invoice", amount: "50000.00", day: -40, due: -10 },
    { kind: "payment", amount: "50000.00", day: -6, method: "transferencia" },
    { kind: "credit", amount: "12500.00", day: -2, invoice: 0 },
  ],
  [
    { kind: "invoice", amount: "30000.00", day: -25, due: 5 },
    { kind: "payment", amount: "10000.00", day: -5, method: "transferencia" },
    { kind: "credit", amount: "40000.00", day: -3 },
    { kind: "invoice", amount: "8000.00", day: -1, due: 14 },
  ],
  [
    { kind: "invoice", amount: "36000.00", day: -25, due: -1 },
    { kind: "payment", amount: "26000.00", day: -3, method: "efectivo" },
    { kind: "credit", amount: "10000.00", day: -2, invoice: 0 },
  ],
];
const uuid = (id, index) =>
  "f74b995e-82c1-4d3a-8e62-" +
  Number(id).toString(16).padStart(8, "0") +
  index.toString(16).padStart(4, "0");
const offset = (day, days) =>
  new Date(Date.parse(day + "T12:00:00Z") + days * 86400000)
    .toISOString()
    .slice(0, 10);

export async function seedSuppliersDemo(
  pool,
  actor,
  { prefix = "DEMO " } = {},
) {
  const repository = new SuppliersRepository({ pool }),
    lock = await pool.getConnection(),
    report = [];
  let acquired = false;
  try {
    const [locks] = await lock.query(
      "SELECT GET_LOCK(CONCAT(DATABASE(),':suppliers-demo-v1'),0) AS acquired",
    );
    if (!locks[0]?.acquired)
      throw Error("Ya hay otra carga DEMO de proveedores en ejecución.");
    acquired = true;
    for (let index = 0; index < names.length; index++) {
      const name = prefix + names[index];
      if (!name.startsWith("DEMO ") || name.length > 50)
        throw Error(
          "Los nombres de esta carga deben ser DEMO y respetar CHAR(50).",
        );
      const email = `proveedor-demo-${index + 1}@demo.invalid`;
      // La auditoría conserva la identidad DEMO aunque el usuario edite el contacto.
      const [owned] = await lock.execute(
        "SELECT p.Id FROM Proveedor p JOIN auditoria_eventos a ON a.registro_id=p.Id WHERE a.modulo='proveedores' AND a.accion='crear' AND JSON_UNQUOTE(JSON_EXTRACT(a.detalle,'$.after.name'))=? AND JSON_UNQUOTE(JSON_EXTRACT(a.detalle,'$.after.contact'))=? AND JSON_UNQUOTE(JSON_EXTRACT(a.detalle,'$.after.email'))=?",
        [name, MARKER, email],
      );
      const [existing] = owned.length
        ? [owned]
        : await lock.execute("SELECT Id FROM Proveedor WHERE Razon_Social=?", [
            name,
          ]);
      if (existing.length > 1)
        throw Error(
          "Hay más de un proveedor con el nombre DEMO esperado; no se modificó ninguno.",
        );
      const id =
        existing[0]?.Id ??
        (
          await repository.save(
            actor,
            supplierInput({
              name,
              address: `DEMO Calle de Prueba ${100 + index}`,
              phone: `DEMO 343 000 000${index + 1}`,
              email,
              contact: MARKER,
              cuit: null,
            }),
          )
        ).id;
      const [events] = await lock.execute(
        "SELECT actor_id,fecha_ms,detalle FROM auditoria_eventos WHERE modulo='proveedores' AND accion='crear' AND registro_id=? ORDER BY id LIMIT 1",
        [id],
      );
      const event = events[0],
        detail =
          typeof event?.detalle === "string"
            ? JSON.parse(event.detalle)
            : event?.detalle;
      if (detail?.after?.contact !== MARKER || detail?.after?.email !== email)
        throw Error(
          "El nombre ya está ocupado por un proveedor ajeno a esta carga. No se alteró.",
        );
      const sourceActor = String(event.actor_id),
        plan = scenarios[index];
      const [completed] = await lock.execute(
        "SELECT id FROM auditoria_eventos WHERE actor_id=? AND modulo IN ('facturas_proveedores','pagos_proveedores','notas_credito_proveedores') AND JSON_UNQUOTE(JSON_EXTRACT(detalle,'$.after.requestId'))=? LIMIT 1",
        [sourceActor, uuid(id, plan.length)],
      );
      if (!completed.length) {
        const day = new Date(Number(event.fecha_ms) - 3 * 3600000)
            .toISOString()
            .slice(0, 10),
          invoices = [];
        let invoiceNumber = 0,
          paymentNumber = 0,
          creditNumber = 0;
        for (let step = 0; step < plan.length; step++) {
          const item = plan[step];
          const input = {
            amount: item.amount,
            date: offset(day, item.day),
            requestId: uuid(id, step + 1),
          };
          if (item.kind === "invoice") {
            input.number = `DEMO-F${String(++invoiceNumber).padStart(3, "0")}`;
            input.dueDate = offset(day, item.due);
          } else if (item.kind === "payment") {
            input.receipt = ++paymentNumber;
            input.method = item.method;
          } else {
            input.number = `DEMO-N${String(++creditNumber).padStart(3, "0")}`;
            input.invoiceId =
              item.invoice === undefined ? null : invoices[item.invoice];
            input.reason =
              "DEMO: bonificación o devolución informativa para probar la cuenta.";
          }
          const result = await repository.financial(
            sourceActor,
            id,
            supplierFinancial(input, item.kind),
          );
          if (item.kind === "invoice") invoices.push(result.id);
        }
      }
      const supplier = await repository.get(id);
      report.push({
        id,
        name: supplier.name,
        debt: supplier.debt,
        overdue: supplier.overdueBalance,
        credit: supplier.credit,
        status: completed.length ? "existente; sin cambios" : "cargado",
      });
    }
    return report;
  } finally {
    if (acquired)
      await lock.query(
        "SELECT RELEASE_LOCK(CONCAT(DATABASE(),':suppliers-demo-v1'))",
      );
    lock.release();
  }
}
async function main() {
  loadEnvFile(new URL("../.env", import.meta.url));
  if (
    process.env.NODE_ENV === "production" ||
    !process.env.DB_NAME?.endsWith("_dev")
  )
    throw Error(
      "Esta carga solo admite una base de desarrollo terminada en _dev.",
    );
  if (process.argv.length > 2)
    throw Error("La carga DEMO no admite argumentos.");
  const pool = mysql.createPool({
    ...mysqlSecurity(),
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: applicationDatabase(),
    charset: "utf8mb4",
    timezone: "Z",
    connectionLimit: 3,
  });
  try {
    const [actors] = await pool.query(
      "SELECT u.Id FROM Usuario u JOIN usuario_seguridad s ON s.usuario_id=u.Id JOIN Rol r ON r.Id=u.Id_Rol WHERE s.activo=1 AND r.`Descripción` IN ('Administrador del sistema','Administrativo general') ORDER BY u.Id LIMIT 1",
    );
    if (!actors.length)
      throw Error(
        "Se requiere un Administrador o Administrativo General activo.",
      );
    const result = await seedSuppliersDemo(pool, String(actors[0].Id));
    console.table(
      result.map((row) => ({
        Proveedor: row.name,
        Deuda: row.debt,
        Vencido: row.overdue,
        "A favor": row.credit,
        Estado: row.status,
      })),
    );
    console.log(
      "Proveedores y movimientos DEMO disponibles. No se modificaron stock, caja ni proveedores reales.",
    );
  } finally {
    await pool.end();
  }
}
if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  try {
    await main();
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
