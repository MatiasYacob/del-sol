// #==========# POLÍTICA GLOBAL; BLOQUEO COMPARTIDO DURANTE CADA OPERACIÓN #==========#
import { ServiceUnavailableException } from "@nestjs/common";
import type { PoolConnection, RowDataPacket } from "mysql2/promise";
export async function stockControl(connection: PoolConnection) {
  const [rows] = await connection.execute<RowDataPacket[]>(
    "SELECT activo,version FROM configuracion_stock WHERE id=1 FOR SHARE",
  );
  if (!rows.length)
    throw new ServiceUnavailableException(
      "Falta instalar la configuración de stock.",
    );
  return Boolean(rows[0].activo);
}
// Las ventas anteriores a esta funcionalidad sí descontaban existencias.
export async function saleTracked(
  connection: PoolConnection,
  kind: "wholesale" | "retail",
  id: number,
) {
  const key = kind === "wholesale" ? "remito_id" : "minorista_id";
  const [rows] = await connection.execute<RowDataPacket[]>(
    `SELECT controla FROM operacion_stock WHERE ${key}=?`,
    [id],
  );
  return rows.length ? Boolean(rows[0].controla) : true;
}
export async function rememberStock(
  connection: PoolConnection,
  kind: "wholesale" | "retail",
  id: number,
  enabled: boolean,
) {
  const key = kind === "wholesale" ? "remito_id" : "minorista_id";
  await connection.execute(
    `INSERT INTO operacion_stock(${key},controla) VALUES (?,?) ON DUPLICATE KEY UPDATE controla=?`,
    [id, enabled ? 1 : 0, enabled ? 1 : 0],
  );
}
