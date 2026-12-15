// #==========# RESTABLECIMIENTO LOCAL Y REVOCACIÓN DE SESIONES #==========#
import * as argon2 from 'argon2';
import { validateAdminInput } from './admin-input.mjs';

export async function resetUserPassword(connection, username, password, confirmation) {
  const message = validateAdminInput('Cuenta', username, password, confirmation);
  if (message) throw Object.assign(new Error(message), { code: 'INVALID_INPUT' });

  const hash = await argon2.hash(password, { type: argon2.argon2id });
  await connection.beginTransaction();
  try {
    const [users] = await connection.execute(
      'SELECT Id FROM Usuario WHERE Nombre = ? FOR UPDATE', [username],
    );
    if (users.length !== 1) throw Object.assign(new Error('No se encontró una cuenta única con ese usuario.'), { code: 'USER_NOT_FOUND' });
    const id = users[0].Id;
    await connection.execute('UPDATE Usuario SET `Contraseña` = ? WHERE Id = ?', [hash, id]);
    await connection.execute('DELETE FROM sesiones WHERE usuario_id = ?', [id]);
    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  }
}
