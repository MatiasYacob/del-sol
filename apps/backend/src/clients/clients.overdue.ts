// #==========# PAGOS APLICADOS A LA DEUDA MÁS ANTIGUA (FIFO) #==========#
import { amountString, cents } from "./clients.validation.js";

const DAY_MS = 24 * 60 * 60 * 1000;
export type DebtCharge = {
  amount: string;
  dateMs: number | string;
  id: number;
};

// Cada pago consume primero los cargos más antiguos. No cambia sus fechas.
// Los cargos provienen del saldo inicial y de remitos mayoristas confirmados.
export function overdueStatus(
  balance: string,
  charges: DebtCharge[],
  paid: string,
  now = Date.now(),
) {
  let availablePayments = cents(paid);
  let expired = 0n;
  let oldest: number | null = null;
  let nextDue: number | null = null;
  let nextDuePending = 0n;
  const ordered = charges
    .map((charge) => ({ ...charge, timestamp: Number(charge.dateMs) }))
    .filter(
      (charge) =>
        Number.isFinite(charge.timestamp) &&
        charge.timestamp > 0 &&
        charge.timestamp <= now,
    )
    .sort((a, b) => a.timestamp - b.timestamp || a.id - b.id);
  for (const charge of ordered) {
    const amount = cents(charge.amount);
    if (amount <= 0n) continue;
    const applied = availablePayments < amount ? availablePayments : amount;
    availablePayments -= applied;
    const pending = amount - applied;
    if (pending === 0n) continue;
    oldest ??= charge.timestamp;
    if (now - charge.timestamp > 30 * DAY_MS) expired += pending;
    else {
      const due = charge.timestamp + 30 * DAY_MS;
      nextDue ??= due;
      // Solo los cargos del próximo vencimiento, no toda la deuda futura.
      if (due === nextDue) nextDuePending += pending;
    }
  }
  // Nunca se muestra deuda vencida por encima del saldo real de la cuenta.
  const outstanding = cents(balance);
  const overdue = outstanding < expired ? outstanding : expired;
  const remaining = outstanding - overdue;
  const nextAmount = nextDuePending < remaining ? nextDuePending : remaining;
  const hasNext = nextDue !== null && nextAmount > 0n;
  return {
    overdue: overdue > 0n,
    overdueBalance: amountString(overdue),
    nextDueAmount: hasNext ? amountString(nextAmount) : null,
    nextDueAt:
      hasNext && nextDue !== null ? new Date(nextDue).toISOString() : null,
    daysUntilNextDue:
      hasNext && nextDue !== null ? Math.ceil((nextDue - now) / DAY_MS) : null,
    oldestDebtAt:
      outstanding > 0n && oldest !== null
        ? new Date(oldest).toISOString()
        : null,
    debtAgeDays:
      outstanding > 0n && oldest !== null
        ? Math.floor((now - oldest) / DAY_MS)
        : null,
  };
}
