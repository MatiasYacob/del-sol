// #==========# PREPARADAS PARA CI: VALIDACIÓN Y LOGIN EN CURSO #==========#
import "reflect-metadata";
import test from "node:test";
import assert from "node:assert/strict";
import * as argon2 from "argon2";
import { changePasswordInput } from "../dist/auth/password.validation.js";
import { AuthService } from "../dist/auth/auth.service.js";

test("cambio propio: política existente, confirmación y exclusión del usuario destino", () => {
  const body = {
    currentPassword: "anterior",
    password: "  Nueva válida de prueba  ",
    confirmation: "  Nueva válida de prueba  ",
  };
  assert.equal(
    changePasswordInput(body).password,
    body.password,
    "No recorta espacios",
  );
  assert.doesNotThrow(() =>
    changePasswordInput({
      ...body,
      password: "a".repeat(256),
      confirmation: "a".repeat(256),
    }),
  );
  for (const change of [
    { currentPassword: "" },
    { currentPassword: "a".repeat(257) },
    { password: "a".repeat(11) },
    { password: "a".repeat(257) },
    { confirmation: "diferente" },
    { currentPassword: body.password },
    { userId: 5 },
    { id: 5 },
    { csrfToken: "extra" },
  ])
    assert.throws(() => changePasswordInput({ ...body, ...change }));
});

test("login: un hash sustituido entre verificación y bloqueo no emite sesión", async () => {
  const previousHash = await argon2.hash("Anterior-para-prueba", {
    type: argon2.argon2id,
  });
  let rolledBack = false,
    released = false,
    inserted = false;
  const auth = new AuthService({
    pool: {
      execute: async () => [
        [{ id: "12", password_hash: previousHash, activo: 1 }],
      ],
      getConnection: async () => ({
        beginTransaction: async () => {},
        execute: async (sql) => {
          if (sql.startsWith("SELECT Id AS id"))
            return [[{ id: 12, password_hash: "hash-de-otra-version" }]];
          if (sql.startsWith("SELECT activo")) return [[{ activo: 1 }]];
          if (sql.startsWith("INSERT INTO sesiones")) inserted = true;
          return [[]];
        },
        commit: async () =>
          assert.fail("No debe confirmar una sesión con credenciales viejas"),
        rollback: async () => {
          rolledBack = true;
        },
        release: () => {
          released = true;
        },
      }),
    },
  });
  await assert.rejects(
    auth.login("cuenta", "Anterior-para-prueba"),
    (e) => e.getStatus?.() === 401,
  );
  assert.equal(inserted, false);
  assert.equal(rolledBack, true);
  assert.equal(released, true);
});
