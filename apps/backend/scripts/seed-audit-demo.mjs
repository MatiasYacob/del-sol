import { applicationDatabase } from "./application-database.mjs";
import { mysqlSecurity } from "./mysql-security.mjs";
// #==========# EVENTOS FICTICIOS PARA VISUALIZAR AUDITORÍA #==========#
// Desde apps/backend: node scripts/seed-audit-demo.mjs
// Para quitar solo estos eventos: node scripts/seed-audit-demo.mjs --remove
import { loadEnvFile } from "node:process";
import mysql from "mysql2/promise";

loadEnvFile(new URL("../.env", import.meta.url));
if (
  process.env.NODE_ENV === "production" ||
  !process.env.DB_NAME?.endsWith("_dev")
) {
  throw new Error(
    "Los eventos demo solo se permiten en una base de desarrollo terminada en _dev.",
  );
}
if (process.argv.slice(2).some((arg) => arg !== "--remove")) {
  throw new Error(
    "Opción desconocida. Usá --remove para quitar los eventos demo.",
  );
}

const MARKER = "del-sol-audit-demo-v1";
const actors = ["DEMO_admin_lucia", "DEMO_admin_martin", "DEMO_admin_sofia"];
// Identidades ficticias sin cuentas asociadas; no se crean usuarios ni empleados.
const ACTOR_BASE = 2000000001;
const owned = `actor_id BETWEEN ? AND ? AND actor_nombre IN (?,?,?)
  AND JSON_UNQUOTE(JSON_EXTRACT(detalle,'$.demo'))=?`;
const params = [ACTOR_BASE, ACTOR_BASE + 2, ...actors, MARKER];
const db = await mysql.createConnection({
  ...mysqlSecurity(),
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: applicationDatabase(),
});

try {
  await db.beginTransaction();
  if (process.argv.includes("--remove")) {
    const [result] = await db.execute(
      "DELETE FROM auditoria_eventos WHERE " + owned,
      params,
    );
    await db.commit();
    console.log(`Eventos demo eliminados: ${result.affectedRows}.`);
  } else {
    const [existing] = await db.execute(
      "SELECT COUNT(*) AS total FROM auditoria_eventos WHERE " + owned,
      params,
    );
    if (Number(existing[0].total)) {
      console.log(
        `Ya hay ${existing[0].total} eventos de esta demo; no se duplicaron.`,
      );
      await db.commit();
    } else {
      const now = Date.now();
      for (let index = 0; index < 30; index++) {
        const kind = index % 7;
        const module = kind < 5 ? "usuarios" : "empleados";
        const action = [
          "crear",
          "editar",
          "activar",
          "desactivar",
          "restablecer_password",
          "crear",
          "editar",
        ][kind];
        const recordId = 1900000100 + index;
        const account = {
          username: `DEMO_operador_${String(index + 1).padStart(2, "0")}`,
          roleId: 3,
          employeeId: recordId,
          active: true,
        };
        const employee = {
          name: "DEMO Empleado",
          surname: `Ejemplo ${index + 1}`,
          document: null,
          phone: null,
        };
        let before = null;
        let after = module === "usuarios" ? account : employee;
        if (action === "editar") {
          before =
            module === "usuarios"
              ? { ...account, roleId: 2 }
              : { ...employee, surname: `Anterior ${index + 1}` };
        } else if (action === "activar") {
          before = { ...account, active: false };
        } else if (action === "desactivar") {
          before = account;
          after = { ...account, active: false };
        } else if (action === "restablecer_password") {
          after = null;
        }
        // Diez recientes, diez de la semana y diez de semanas anteriores.
        const daysAgo =
          index < 10 ? 0 : index < 20 ? 1 + (index % 6) : 8 + (index % 14);
        const occurredAt = now - daysAgo * 86400000 - (index + 1) * 60000;
        await db.execute(
          `INSERT INTO auditoria_eventos
          (fecha_ms,actor_id,actor_nombre,modulo,accion,registro_id,detalle)
          VALUES (?,?,?,?,?,?,?)`,
          [
            occurredAt,
            ACTOR_BASE + (index % 3),
            actors[index % 3],
            module,
            action,
            recordId,
            JSON.stringify({ demo: MARKER, before, after }),
          ],
        );
      }
      await db.commit();
      console.log(
        "Creados 30 eventos ficticios: 3 actores DEMO, 2 módulos y 5 actividades. Sin modificar cuentas ni empleados.",
      );
    }
  }
} catch (error) {
  await db.rollback();
  console.error("No se pudo completar la carga demo:", error.code ?? "ERROR");
  process.exitCode = 1;
} finally {
  await db.end();
}
