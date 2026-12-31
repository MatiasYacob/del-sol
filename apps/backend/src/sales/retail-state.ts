// #==========# UNA PROYECCIÓN VIGENTE PARA DOCUMENTOS, DEVOLUCIONES Y REPORTES #==========#
import type { Pool, PoolConnection, RowDataPacket } from "mysql2/promise";
export const retailCorrectionJoin = ` LEFT JOIN venta_minorista_correccion rc ON rc.venta_id=v.Id
 AND rc.version=(SELECT MAX(rcv.version) FROM venta_minorista_correccion rcv WHERE rcv.venta_id=v.Id)`;
export const retailActive = "COALESCE(rc.estado,'')<>'anulada'";
export const parseRetailJson = (value: any) =>
  typeof value === "string" ? JSON.parse(value) : value;
export async function retailState(
  db: Pool | PoolConnection,
  id: number,
  lock = false,
) {
  const [rows] = await db.execute<RowDataPacket[]>(
    "SELECT version,estado,motivo,fecha_ms,datos_despues FROM venta_minorista_correccion WHERE venta_id=? ORDER BY version DESC LIMIT 1" +
      (lock ? " FOR UPDATE" : ""),
    [id],
  );
  const row = rows[0];
  let payments: any[];
  if (row) payments = parseRetailJson(row.datos_despues).payments;
  else {
    const [original] = await db.execute<RowDataPacket[]>(
      "SELECT Id AS id,Monto AS amount,Medio_Pago AS method,Referencia AS reference FROM Cobro_Minorista WHERE Id_Venta_Minorista=? ORDER BY Id" +
        (lock ? " FOR UPDATE" : ""),
      [id],
    );
    payments = original;
  }
  return {
    version: Number(row?.version ?? 0),
    cancelled: row?.estado === "anulada",
    correctionReason: row?.motivo ?? "",
    correctedAt: row ? new Date(Number(row.fecha_ms)).toISOString() : null,
    payments,
  };
}
