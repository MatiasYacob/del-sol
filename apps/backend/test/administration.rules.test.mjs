// #==========# REGLAS DE VALIDACIÓN Y ÚLTIMO ADMINISTRADOR #==========#
import test from "node:test";
import assert from "node:assert/strict";
import { AdministrationRepository } from "../dist/administration/administration.repository.js";
import {
  createUserInput,
  employeeInput,
  userInput,
  listQuery,
} from "../dist/administration/validation.js";

test("respeta longitudes, INT original, rol único y selección excluyente de empleado", () => {
  const employee = {
    name: "Persona",
    surname: "Prueba",
    document: 12345678,
    phone: null,
  };
  assert.equal(employeeInput(employee).document, 12345678);
  assert.throws(
    () => employeeInput({ ...employee, document: 2147483648 }),
    /INT/,
  );
  assert.throws(
    () => employeeInput({ ...employee, name: "a".repeat(51) }),
    /50/,
  );
  assert.throws(
    () => userInput({ username: "cuenta", roleId: [1, 2], employeeId: 1 }),
    /identificador/,
  );
  assert.throws(
    () =>
      createUserInput({
        username: "cuenta",
        roleId: 1,
        employeeId: 1,
        employee,
        password: "abcdefghijkl",
        confirmation: "abcdefghijkl",
      }),
    /no ambos/,
  );
  assert.throws(() => listQuery({ page: "-1" }), /identificador/);
  assert.throws(() => listQuery({ pageSize: "51" }), /rango/);
  assert.throws(() => listQuery({ search: ["dato"] }), /texto/);
});

test("no puede desactivarse ni degradarse al último administrador activo", async () => {
  const repository = new AdministrationRepository({});
  let count = 1;
  const connection = {
    async execute(sql) {
      assert.match(sql, /FOR UPDATE/);
      return [Array.from({ length: count }, (_, index) => ({ Id: index + 1 }))];
    },
  };
  const current = { id: 1, active: true, role: "Administrador del sistema" };
  await assert.rejects(
    repository.protectLastAdmin(
      connection,
      current,
      "Administrador del sistema",
      false,
    ),
    (error) => error.getStatus() === 409,
  );
  await assert.rejects(
    repository.protectLastAdmin(
      connection,
      current,
      "Administrativo de ventas",
      true,
    ),
    (error) => error.getStatus() === 409,
  );
  await repository.protectLastAdmin(
    connection,
    current,
    "Administrador del sistema",
    true,
  );
  count = 2;
  await repository.protectLastAdmin(
    connection,
    current,
    "Administrativo de ventas",
    true,
  );
});

test("revalida permisos dentro de la transacción y revierte sin ejecutar la escritura", async () => {
  const calls = [];
  const connection = {
    async beginTransaction() {
      calls.push("begin");
    },
    async execute(sql) {
      calls.push(sql.includes("FROM Rol") ? "lock-role" : "check-actor");
      return [[]];
    },
    async rollback() {
      calls.push("rollback");
    },
    release() {
      calls.push("release");
    },
  };
  const repository = new AdministrationRepository({
    pool: {
      async getConnection() {
        return connection;
      },
    },
  });
  await assert.rejects(
    repository.transaction("123", async () => {
      throw Error("No debe ejecutarse");
    }),
    (error) => error.getStatus() === 403,
  );
  assert.deepEqual(calls, [
    "begin",
    "lock-role",
    "check-actor",
    "rollback",
    "release",
  ]);
});
