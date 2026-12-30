// #==========# ORDEN COMPARTIDO DE BLOQUEOS PARA LOGIN Y CAMBIO DE CONTRASEÑA #==========#
import type { PoolConnection, RowDataPacket } from "mysql2/promise";

// Bloquear primero Usuario impide emitir una sesión a partir de un hash sustituido.
// El estado se vuelve a leer bajo bloqueo; la lectura previa solo permite verificar Argon2.
export async function lockCredentials(connection: PoolConnection, id: string) {
  const [users] = await connection.execute<RowDataPacket[]>(
    "SELECT Id AS id,`Contraseña` AS password_hash FROM Usuario WHERE Id=? FOR UPDATE",
    [id],
  );
  if (!users[0]) return null;
  const [states] = await connection.execute<RowDataPacket[]>(
    "SELECT activo FROM usuario_seguridad WHERE usuario_id=? FOR UPDATE",
    [id],
  );
  return {
    id: String(users[0].id),
    hash: String(users[0].password_hash),
    active: Boolean(states[0]?.activo),
  };
}
