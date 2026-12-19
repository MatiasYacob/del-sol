// #==========# LIBRO DE CAJA: LOS CIERRES NO SE REESCRIBEN #==========#
import { ConflictException } from "@nestjs/common";
import type { PoolConnection, RowDataPacket } from "mysql2/promise";
import { amountString, cents } from "../clients/clients.validation.js";
export const dbDate = (ms = Date.now()) =>
  new Date(ms).toISOString().slice(0, 23).replace("T", " ");
export async function lockTill(
  c: PoolConnection,
  actor: string,
  id?: number,
  local?: number,
) {
  const [rows] = await c.execute<RowDataPacket[]>(
    "SELECT * FROM Caja_Turno WHERE Id_Usuario=? AND Fecha_Cierre IS NULL" +
      (id === undefined ? "" : " AND Id=?") +
      (local === undefined ? "" : " AND Local=?") +
      " ORDER BY Id FOR UPDATE",
    [
      actor,
      ...(id === undefined ? [] : [id]),
      ...(local === undefined ? [] : [local]),
    ],
  );
  if (rows.length !== 1)
    throw new ConflictException(
      "Elegí una caja abierta propia del local. Abrila desde Caja si todavía no existe.",
    );
  return rows[0];
}
export async function postCash(
  c: PoolConnection,
  actor: string,
  till: number,
  source: { payment?: number; collection?: number; refund?: number },
  amount: string,
  method: string,
  type: "ingreso" | "egreso",
  key: string,
  reason: string,
) {
  if (method === "efectivo") {
    const [rows] = await c.execute<RowDataPacket[]>(
      "SELECT t.Fondo_Inicial+COALESCE((SELECT SUM(CASE WHEN m.Tipo='ingreso' THEN m.Monto ELSE -m.Monto END) FROM Movimiento_Caja m WHERE m.Id_Caja_Turno=t.Id AND m.Medio_Pago='efectivo'),0) AS available FROM Caja_Turno t WHERE t.Id=?",
      [till],
    );
    const value = String(rows[0]?.available ?? "0.00"),
      available = value.startsWith("-") ? -cents(value.slice(1)) : cents(value);
    if (
      type === "ingreso" &&
      available + cents(amount) > 9999999999999999999999n
    )
      throw new ConflictException(
        "El efectivo esperado supera la capacidad de la caja.",
      );
    if (type === "egreso" && available < cents(amount))
      throw new ConflictException(
        "No hay efectivo suficiente en esa caja para el egreso.",
      );
  }
  await c.execute(
    "INSERT INTO Movimiento_Caja(Id_Caja_Turno,Id_Usuario,Fecha,Tipo,Medio_Pago,Monto,Id_Cobro_Minorista,Id_Pago_Cte,Id_Reintegro,Clave_Operacion,Motivo) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
    [
      till,
      actor,
      dbDate(),
      type,
      method,
      amount,
      source.collection ?? null,
      source.payment ?? null,
      source.refund ?? null,
      key,
      reason.slice(0, 250),
    ],
  );
}
export async function cashSummary(c: PoolConnection, till: RowDataPacket) {
  const [rows] = await c.execute<RowDataPacket[]>(
    "SELECT Medio_Pago AS method,Tipo AS type,CAST(SUM(Monto) AS CHAR) AS amount FROM Movimiento_Caja WHERE Id_Caja_Turno=? GROUP BY Medio_Pago,Tipo",
    [till.Id],
  );
  const groups = new Map<
    string,
    { method: string; income: bigint; expense: bigint }
  >();
  for (const row of rows) {
    const value = groups.get(row.method) ?? {
      method: row.method,
      income: 0n,
      expense: 0n,
    };
    value[row.type === "ingreso" ? "income" : "expense"] += cents(row.amount);
    groups.set(row.method, value);
  }
  const balances = [...groups.values()].map((v) => ({
    method: v.method,
    income: amountString(v.income),
    expense: amountString(v.expense),
    net: signed(v.income - v.expense),
  }));
  const cash = groups.get("efectivo"),
    expected =
      cents(till.Fondo_Inicial) + (cash?.income ?? 0n) - (cash?.expense ?? 0n);
  return { methods: balances, expectedCash: signed(expected) };
}
export const signed = (value: bigint) =>
  value < 0n ? "-" + amountString(-value) : amountString(value);
