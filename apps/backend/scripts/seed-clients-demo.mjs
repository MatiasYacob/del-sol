import { applicationDatabase } from "./application-database.mjs";
import { mysqlSecurity } from "./mysql-security.mjs";
// #==========# CLIENTES FICTICIOS PARA DESARROLLO #==========#
// Ejecutar desde la raíz: node apps/backend/scripts/seed-clients-demo.mjs
// Requiere compilar el backend. No modifica registros existentes ni el manual.
import { loadEnvFile } from "node:process";
import { randomUUID } from "node:crypto";
import mysql from "mysql2/promise";
import { ClientsRepository } from "../dist/clients/clients.repository.js";

loadEnvFile(new URL("../.env", import.meta.url));
if (
  process.env.NODE_ENV === "production" ||
  !process.env.DB_NAME?.endsWith("_dev")
)
  throw new Error(
    "La demo solo se permite en una base de desarrollo terminada en _dev.",
  );
if (process.argv.length > 2) throw new Error("La carga no admite argumentos.");

const pool = mysql.createPool({
  ...mysqlSecurity(),
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: applicationDatabase(),
  charset: "utf8mb4",
  connectionLimit: 2,
});
const repository = new ClientsRepository({ pool });
const lock = await pool.getConnection();
let locked = false;
try {
  const [locks] = await lock.query(
    "SELECT GET_LOCK('del-sol-clients-demo-v1',0) AS acquired",
  );
  if (!locks[0].acquired)
    throw new Error("Ya hay otra carga demo en ejecución.");
  locked = true;
  const [existing] = await lock.query(
    "SELECT id FROM Cliente WHERE Nombre LIKE 'DEMO %' LIMIT 1",
  );
  if (existing.length) {
    console.log(
      "Ya existen clientes DEMO; no se sobrescribieron ni duplicaron.",
    );
  } else {
    const [actors] = await lock.query(`SELECT u.Id FROM Usuario u
      JOIN usuario_seguridad s ON s.usuario_id=u.Id JOIN Rol r ON r.Id=u.Id_Rol
      WHERE s.activo=1 AND r.\`Descripción\` IN ('Administrador del sistema','Administrativo general')
      ORDER BY u.Id LIMIT 1`);
    if (!actors.length)
      throw new Error(
        "Se requiere un administrador activo para registrar la carga en auditoría.",
      );
    const actor = String(actors[0].Id);
    // #==========# UNA TRANSACCIÓN: CONTACTOS, CUENTAS Y AUDITORÍA #==========#
    const result = await repository.transaction(
      actor,
      async (connection, role) => {
        const [cash] = await connection.execute(
          "SELECT Id FROM Caja_Turno WHERE Id_Usuario=? AND Local=1 AND Fecha_Cierre IS NULL",
          [actor],
        );
        let demoTill = cash[0]?.Id;
        if (!demoTill) {
          const [created] = await connection.execute(
            "INSERT INTO Caja_Turno(Local,Id_Usuario,Fecha_Apertura,Fondo_Inicial,Observacion,Request_Id) VALUES (1,?,UTC_TIMESTAMP(3),0.00,?,?)",
            [actor, "DEMO: caja de carga inicial ficticia.", randomUUID()],
          );
          demoTill = created.insertId;
        }
        const zones = [];
        for (const city of ["Paraná", "Santa Fe", "Oro Verde", "Crespo"]) {
          const zone = await repository.saveZone(
            connection,
            actor,
            `DEMO ${city}`,
          );
          zones.push(zone);
          for (const sector of ["Centro", "Periferia"])
            await repository.saveZone(
              connection,
              actor,
              `DEMO ${city} ${sector}`,
              undefined,
              zone.id,
            );
        }
        const names = [
          "Almacén El Encuentro",
          "Autoservicio La Plaza",
          "Kiosco La Esquina",
          "Mercado Los Aromos",
          "Despensa Las Acacias",
          "Comercial Horizonte",
          "Minimercado El Puente",
          "Proveeduría La Estación",
          "Almacén Los Álamos",
          "Autoservicio El Molino",
          "Kiosco El Faro",
          "Comercial Las Palmeras",
        ];
        let payments = 0;
        for (const [index, name] of names.entries()) {
          const client = await repository.save(connection, actor, {
            name: `DEMO ${name}`,
            cuit: null,
            address: `Calle Ficticia ${100 + index * 25}`,
            phone: `TELEFONO DEMO ${index + 1}`,
            email: `cliente${index + 1}@demo.invalid`,
            zoneId: zones[index % zones.length].id,
          });
          // Tres casos por zona: deuda parcial, cuenta cancelada y cuenta nueva.
          if (index < 8) {
            await repository.financial(
              connection,
              actor,
              role,
              client.id,
              {
                amount: index < 4 ? "45000.75" : "18500.50",
                reason: "DEMO: deuda ficticia para probar la cuenta corriente.",
                method: "",
                reference: "",
                note: "",
                requestId: randomUUID(),
              },
              false,
            );
            await repository.financial(
              connection,
              actor,
              role,
              client.id,
              {
                amount: index < 4 ? "12500.25" : "18500.50",
                tillId: demoTill,
                method: index % 2 ? "transferencia" : "efectivo",
                reference: `DEMO-PAGO-${index + 1}`,
                note: "DEMO: pago ficticio de prueba.",
                reason: "",
                requestId: randomUUID(),
              },
              true,
            );
            payments++;
          }
          if (index === 7)
            await repository.status(connection, actor, client.id, false);
        }
        return {
          zonas: zones.length,
          subzonas: zones.length * 2,
          clientes: names.length,
          conDeuda: 4,
          cuentasCanceladas: 4,
          cuentasNuevas: 4,
          dadosDeBaja: 1,
          pagos: payments,
        };
      },
    );
    console.log(JSON.stringify(result));
  }
} catch (error) {
  console.error("No se pudo cargar la demo:", error.code ?? error.message);
  process.exitCode = 1;
} finally {
  if (locked)
    await lock.query("SELECT RELEASE_LOCK('del-sol-clients-demo-v1')");
  lock.release();
  await pool.end();
}
