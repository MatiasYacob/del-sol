// #==========# FECHAS, FILTROS Y EXCLUSIÓN DE SECRETOS #==========#
import test from "node:test";
import assert from "node:assert/strict";
import { auditQuery } from "../dist/audit/audit.query.js";
import { auditSnapshot, writeAudit } from "../dist/audit/audit.writer.js";

test("auditoría: fechas inclusivas argentinas y filtros estrictos", () => {
  const query = auditQuery({
    from: "2026-12-14",
    to: "2026-12-14",
    actorId: "3",
    pageSize: "50",
  });
  assert.equal(query.from, Date.parse("2026-12-14T03:00:00Z"));
  assert.equal(query.to, Date.parse("2026-12-15T03:00:00Z"));
  assert.equal(query.actorId, 3);
  for (const input of [
    { from: "2026-02-30" },
    { from: "2026-02-29" },
    { from: "2026-12-15", to: "2026-12-14" },
    { from: ["2026-12-14"] },
    { search: ["a"] },
    { user: "a".repeat(51) },
    { module: "modulo_inexistente" },
    { action: "borrar" },
    { pageSize: "51" },
    { actorId: "1 OR 1=1" },
    { orderBy: "id" },
    { page: "0" },
  ])
    assert.throws(() => auditQuery(input));
  assert.doesNotThrow(() =>
    auditQuery({ from: "2028-02-29", to: "2028-02-29" }),
  );
});

test("auditoría: lista permitida y error de persistencia propagado", async () => {
  const record = {
    username: "cuenta",
    roleId: 1,
    employeeId: 2,
    active: true,
    password: "secreto",
    password_hash: "hash",
    csrfToken: "token",
    Contraseña: "hash2",
  };
  assert.deepEqual(Object.keys(auditSnapshot("usuarios", record)), [
    "username",
    "roleId",
    "employeeId",
    "active",
  ]);
  let calls = 0;
  const connection = {
    async execute(sql, params) {
      calls++;
      assert.ok(!JSON.stringify(params).includes("secreto"));
      assert.match(sql, /INSERT INTO auditoria_eventos/);
      throw new Error("Fallo de auditoría");
    },
  };
  await assert.rejects(
    writeAudit(connection, "1", "usuarios", "crear", 2, undefined, record),
    /Fallo de auditoría/,
  );
  assert.equal(calls, 1);
  await writeAudit(connection, "1", "usuarios", "editar", 2, record, record);
  assert.equal(calls, 1, "Una edición sin cambios no crea un evento ficticio");
});
