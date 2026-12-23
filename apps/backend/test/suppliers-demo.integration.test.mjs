// #==========# DEMO: SALDOS REALES Y REPETICIÓN SIN DUPLICADOS NI RESTAURACIONES #==========#
import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import mysql from "mysql2/promise";
import * as argon2 from "argon2";
import { mysqlSecurity } from "../scripts/mysql-security.mjs";
import { seedSuppliersDemo } from "../scripts/seed-suppliers-demo.mjs";
import { SuppliersRepository } from "../dist/suppliers/suppliers.repository.js";
import {
  supplierFinancial,
  supplierInput,
  supplierToday,
} from "../dist/suppliers/suppliers.validation.js";
import "./test-env.mjs";
test(
  "proveedores DEMO: saldos vencidos y a favor, FIFO, reejecución y conservación de pruebas del usuario",
  { timeout: 60000 },
  async () => {
    const pool = mysql.createPool({
      ...mysqlSecurity(),
      host: process.env.DB_HOST,
      port: Number(process.env.DB_PORT || 3306),
      user: process.env.DB_USER,
      password: process.env.DB_PASSWORD,
      database: process.env.DB_NAME,
      charset: "utf8mb4",
      timezone: "Z",
      connectionLimit: 3,
    });
    const prefix = "DEMO seed_" + randomBytes(4).toString("hex") + " ";
    let actor, employee;
    try {
      const [roles] = await pool.execute(
        "SELECT Id FROM Rol WHERE `Descripción`='Administrador del sistema'",
      );
      const [e] = await pool.execute(
        "INSERT INTO Empleado(Nombre,Apellido) VALUES (?,?)",
        ["Prueba demo", "Proveedores"],
      );
      employee = e.insertId;
      const [u] = await pool.execute(
        "INSERT INTO Usuario(Nombre,`Contraseña`,Id_empleado,Id_Rol) VALUES (?,?,?,?)",
        [
          "seed_" + randomBytes(6).toString("hex"),
          await argon2.hash(randomBytes(24)),
          employee,
          roles[0].Id,
        ],
      );
      actor = String(u.insertId);
      await pool.execute(
        "INSERT INTO usuario_seguridad(usuario_id) VALUES (?)",
        [actor],
      );
      const first = await seedSuppliersDemo(pool, actor, { prefix });
      assert.equal(first.length, 6);
      assert.deepEqual(
        first.map((row) => [row.debt, row.overdue, row.credit]),
        [
          ["178000.00", "100000.00", "0.00"],
          ["90000.00", "90000.00", "0.00"],
          ["40000.00", "0.00", "0.00"],
          ["0.00", "0.00", "12500.00"],
          ["0.00", "0.00", "12000.00"],
          ["0.00", "0.00", "0.00"],
        ],
      );
      const ids = first.map((row) => row.id),
        slots = ids.map(() => "?").join(",");
      const counts = async () => {
        const result = [];
        for (const table of [
          "Factura",
          "Pago_a_Proveedor",
          "Nota_Credito_Proveedor",
        ]) {
          const [rows] = await pool.execute(
            `SELECT COUNT(*) AS total FROM ${table} WHERE Id_Proveedor IN (${slots})`,
            ids,
          );
          result.push(rows[0].total);
        }
        return result;
      };
      const before = await counts();
      assert.deepEqual(before, [9, 6, 6]);
      const second = await seedSuppliersDemo(pool, actor, { prefix });
      assert.deepEqual(await counts(), before);
      assert.ok(second.every((row) => row.status === "existente; sin cambios"));
      // El usuario puede probar un pago: volver a ejecutar la demo no lo deshace.
      const repository = new SuppliersRepository({ pool });
      await repository.financial(
        actor,
        first[0].id,
        supplierFinancial(
          {
            receipt: 99,
            amount: "1000.00",
            date: supplierToday(),
            method: "transferencia",
            requestId: randomUUID(),
          },
          "payment",
        ),
      );
      const renamed = prefix + "Editado";
      await repository.save(
        actor,
        supplierInput({
          name: renamed,
          address: "DEMO cambio del usuario",
          contact: "Contacto cambiado",
        }),
        first[0].id,
      );
      const third = await seedSuppliersDemo(pool, actor, { prefix });
      assert.equal(third[0].id, first[0].id);
      assert.equal(third[0].name, renamed);
      assert.equal(third[0].debt, "177000.00");
      assert.equal(third[0].overdue, "99000.00");
      assert.deepEqual(await counts(), [9, 7, 6]);
    } finally {
      const [suppliers] = await pool.execute(
        "SELECT Id FROM Proveedor WHERE LEFT(Razon_Social,?)=?",
        [prefix.length, prefix],
      );
      for (const { Id: id } of suppliers) {
        await pool.execute(
          "DELETE ap FROM Aplicacion_Cuenta_Proveedor ap JOIN Factura f ON f.Id=ap.Id_Factura WHERE f.Id_Proveedor=?",
          [id],
        );
        await pool.execute(
          "DELETE FROM Nota_Credito_Proveedor WHERE Id_Proveedor=?",
          [id],
        );
        await pool.execute(
          "DELETE FROM Pago_a_Proveedor WHERE Id_Proveedor=?",
          [id],
        );
        await pool.execute("DELETE FROM Factura WHERE Id_Proveedor=?", [id]);
        await pool.execute(
          "DELETE FROM Cuenta_Con_Proveedor WHERE Id_Proveedor=?",
          [id],
        );
        await pool.execute(
          "DELETE FROM proveedor_estado WHERE proveedor_id=?",
          [id],
        );
        await pool.execute("DELETE FROM Proveedor WHERE Id=?", [id]);
      }
      if (actor) {
        await pool.execute("DELETE FROM auditoria_eventos WHERE actor_id=?", [
          actor,
        ]);
        await pool.execute("DELETE FROM usuario_seguridad WHERE usuario_id=?", [
          actor,
        ]);
        await pool.execute("DELETE FROM Usuario WHERE Id=?", [actor]);
      }
      if (employee)
        await pool.execute("DELETE FROM Empleado WHERE Id=?", [employee]);
      await pool.end();
    }
  },
);
