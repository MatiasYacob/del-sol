import test from 'node:test';
import assert from 'node:assert/strict';
import * as argon2 from 'argon2';
import { resetUserPassword } from '../scripts/reset-password-core.mjs';

test('cambia el hash e invalida solo las sesiones de la cuenta elegida en una transacción', async () => {
  const calls = [];
  let storedHash;
  const connection = {
    async beginTransaction() { calls.push('begin'); },
    async commit() { calls.push('commit'); },
    async rollback() { calls.push('rollback'); },
    async execute(sql, args) {
      if (sql.startsWith('SELECT')) { assert.deepEqual(args, ['cuenta']); return [[{ Id: 42 }]]; }
      if (sql.startsWith('UPDATE')) { storedHash = args[0]; assert.equal(args[1], 42); calls.push('update'); }
      if (sql.startsWith('DELETE')) { assert.deepEqual(args, [42]); calls.push('delete'); }
      return [{ affectedRows: 1 }];
    },
  };
  await resetUserPassword(connection, 'cuenta', 'clave-solo-de-prueba', 'clave-solo-de-prueba');
  assert.deepEqual(calls, ['begin', 'update', 'delete', 'commit']);
  assert.ok(await argon2.verify(storedHash, 'clave-solo-de-prueba'));
  assert.notEqual(storedHash, 'clave-solo-de-prueba');
});

test('una cuenta inexistente revierte y una confirmación distinta no escribe datos', async () => {
  const calls = [];
  const connection = {
    async beginTransaction() { calls.push('begin'); },
    async rollback() { calls.push('rollback'); },
    async execute() { return [[]]; },
  };
  await assert.rejects(resetUserPassword(connection, 'ausente', 'clave-solo-de-prueba', 'clave-solo-de-prueba'), { code: 'USER_NOT_FOUND' });
  assert.deepEqual(calls, ['begin', 'rollback']);
  calls.length = 0;
  await assert.rejects(resetUserPassword(connection, 'cuenta', 'clave-solo-de-prueba', 'diferente'), { code: 'INVALID_INPUT' });
  assert.deepEqual(calls, []);
});
