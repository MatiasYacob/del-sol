// #==========# PREPARADA PARA GITHUB ACTIONS; SOLO REGISTROS TEMPORALES #==========#
import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import mysql from "mysql2/promise";
import * as argon2 from "argon2";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "../dist/app.module.js";
import { AuthService } from "../dist/auth/auth.service.js";
import { mysqlSecurity } from "../scripts/mysql-security.mjs";
import "./test-env.mjs";

test(
  "arqueo y cierre: MySQL completo, resumen guardado, permisos y lectura sin escrituras",
  { timeout: 60000 },
  async () => {
    const db = await mysql.createConnection({
      ...mysqlSecurity(),
      host: process.env.DB_HOST,
      port: Number(process.env.DB_PORT || 3306),
      user: process.env.DB_USER,
      password: process.env.DB_PASSWORD,
      database: process.env.DB_NAME,
    });
    const prefix = "cd_" + randomBytes(5).toString("hex"),
      password = randomBytes(20).toString("hex"),
      users = [],
      employees = [],
      payments = [],
      tills = [];
    let app, zone, client, account;
    try {
      const [roles] = await db.query(
        "SELECT Id,`Descripción` AS description FROM Rol",
      );
      const hash = await argon2.hash(password);
      for (const description of [
        "Administrador del sistema",
        "Administrativo general",
        "Administrativo de ventas",
        "Administrativo de ventas",
      ]) {
        const [e] = await db.execute(
          "INSERT INTO Empleado(Nombre,Apellido) VALUES (?,?)",
          [prefix, String(users.length)],
        );
        employees.push(e.insertId);
        const [u] = await db.execute(
          "INSERT INTO Usuario(Nombre,`Contraseña`,Id_empleado,Id_Rol) VALUES (?,?,?,?)",
          [
            prefix + users.length,
            hash,
            e.insertId,
            roles.find((r) => r.description === description).Id,
          ],
        );
        users.push(u.insertId);
        await db.execute(
          "INSERT INTO usuario_seguridad(usuario_id) VALUES (?)",
          [u.insertId],
        );
      }
      for (const owner of [users[2], users[3]]) {
        const [t] = await db.execute(
          "INSERT INTO Caja_Turno(Local,Id_Usuario,Fecha_Apertura,Fondo_Inicial,Observacion,Request_Id) VALUES (1,?,'2026-12-01 10:00:00.000','100.00',?,?)",
          [owner, prefix, randomUUID()],
        );
        tills.push(t.insertId);
      }
      const [z] = await db.execute(
        "INSERT INTO Zona(`Descripción`) VALUES (?)",
        [prefix],
      );
      zone = z.insertId;
      const [cl] = await db.execute(
        "INSERT INTO Cliente(Nombre,`Dirección`,`Teléfono`,Mail,Id_Zona,Estado) VALUES (?,'Prueba','123','test@example.invalid',?,1)",
        [prefix, zone],
      );
      client = cl.insertId;
      const [a] = await db.execute(
        "INSERT INTO Cuenta_Cte(ID_Cliente,Saldo) VALUES (?,0)",
        [client],
      );
      account = a.insertId;
      for (let i = 0; i < 13; i++) {
        const amount = i === 12 ? "0.30" : "0.10";
        const [p] = await db.execute(
          "INSERT INTO Pago_Cte(ID_Cliente,ID_Cuenta_Cte,Monto,Id_Usuario) VALUES (?,?,?,?)",
          [client, account, amount, users[2]],
        );
        payments.push(p.insertId);
        await db.execute(
          "INSERT INTO Movimiento_Caja(Id_Caja_Turno,Id_Usuario,Fecha,Tipo,Medio_Pago,Monto,Id_Pago_Cte,Clave_Operacion,Motivo) VALUES (?,?,'2026-12-01 12:00:00.000',?,?,?,?,?,?)",
          [
            tills[0],
            users[2],
            i === 12 ? "egreso" : "ingreso",
            i % 2 ? "tarjeta" : "efectivo",
            amount,
            p.insertId,
            prefix + i,
            "Movimiento " + i,
          ],
        );
      }
      app = await NestFactory.create(AppModule, { logger: false });
      app.setGlobalPrefix("api");
      await app.listen(0, "127.0.0.1");
      const base = (await app.getUrl()) + "/api",
        auth = app.get(AuthService),
        headers = [];
      for (let i = 0; i < users.length; i++) {
        const token = await auth.login(prefix + i, password),
          session = await auth.findSession(token);
        headers.push({
          Cookie: `del_sol_session=${token}`,
          Origin: process.env.FRONTEND_ORIGIN,
          "X-CSRF-Token": session.csrfToken,
          "Content-Type": "application/json",
        });
      }
      const get = (id, h = headers[2], suffix = "/comprobante") =>
        fetch(`${base}/caja/${id}${suffix}`, { headers: h });
      const snapshot = async () => {
        const [boxes] = await db.execute(
          "SELECT * FROM Caja_Turno WHERE Id IN (?,?) ORDER BY Id",
          tills,
        );
        const [moves] = await db.execute(
          "SELECT * FROM Movimiento_Caja WHERE Id_Caja_Turno IN (?,?) ORDER BY Id",
          tills,
        );
        const [events] = await db.query(
          "SELECT * FROM auditoria_eventos WHERE actor_id IN (?) ORDER BY id",
          [users],
        );
        return JSON.stringify({ boxes, moves, events });
      };
      const before = await snapshot();
      assert.equal((await get(tills[0], {})).status, 401);
      assert.equal((await get(tills[0], headers[3])).status, 403);
      assert.equal((await get(2147483647)).status, 404);
      assert.equal(
        (await get(tills[0], headers[2], "/comprobante?page=2")).status,
        400,
      );
      const res = await get(tills[0]);
      assert.equal(res.status, 200);
      assert.equal(res.headers.get("cache-control"), "no-store");
      const open = await res.json();
      assert.equal(open.kind, "arqueo");
      assert.equal(open.movements.length, 13);
      assert.equal(open.summary.expectedCash, "100.30");
      assert.equal(open.summary.income, "1.20");
      assert.equal(open.summary.expense, "0.30");
      assert.equal(open.summary.net, "0.90");
      assert.equal(open.declared, null);
      assert.equal(
        (await (await get(tills[0], headers[0])).json()).id,
        tills[0],
      );
      assert.equal((await get(tills[0], headers[1])).status, 200);
      const empty = await (await get(tills[1], headers[3])).json();
      assert.equal(empty.movements.length, 0);
      assert.equal(empty.summary.expectedCash, "100.00");
      assert.equal(await snapshot(), before);
      const closed = await fetch(`${base}/caja/${tills[0]}/cerrar`, {
        method: "POST",
        headers: headers[2],
        body: JSON.stringify({
          declared: "100.25",
          note: "Recuento final",
          requestId: randomUUID(),
        }),
      });
      assert.equal(closed.status, 201);
      const frozen = await snapshot(),
        doc = await (await get(tills[0])).json();
      assert.equal(doc.kind, "cierre");
      assert.equal(doc.declared, "100.25");
      assert.equal(doc.difference, "-0.05");
      assert.equal(doc.closingNote, "Recuento final");
      assert.equal(doc.movements.length, 13);
      assert.deepEqual(doc.summary, open.summary);
      assert.deepEqual(
        (await (await get(tills[0])).json()).summary,
        doc.summary,
      );
      assert.equal(await snapshot(), frozen);
    } finally {
      await app?.close();
      for (const id of tills) {
        await db.execute(
          "DELETE FROM auditoria_eventos WHERE modulo='caja' AND registro_id=?",
          [id],
        );
        await db.execute("DELETE FROM Movimiento_Caja WHERE Id_Caja_Turno=?", [
          id,
        ]);
        await db.execute("DELETE FROM Caja_Turno WHERE Id=?", [id]);
      }
      for (const id of payments)
        await db.execute("DELETE FROM Pago_Cte WHERE Id=?", [id]);
      if (account)
        await db.execute("DELETE FROM Cuenta_Cte WHERE Id=?", [account]);
      if (client) await db.execute("DELETE FROM Cliente WHERE id=?", [client]);
      if (zone) await db.execute("DELETE FROM Zona WHERE Id=?", [zone]);
      for (const id of users) {
        await db.execute("DELETE FROM sesiones WHERE usuario_id=?", [id]);
        await db.execute("DELETE FROM usuario_seguridad WHERE usuario_id=?", [
          id,
        ]);
        await db.execute("DELETE FROM Usuario WHERE Id=?", [id]);
      }
      for (const id of employees)
        await db.execute("DELETE FROM Empleado WHERE Id=?", [id]);
      await db.end();
    }
  },
);
