// #==========# SELECTOR DE CAJA Y OPERACIONES CON REINTENTO IDEMPOTENTE #==========#
import { useEffect, useState } from "react";
import { ProductRequestError } from "../products/api";
import type { Page, RequestApi } from "../products/api";
export type Till = {
  id: number;
  local: number;
  userId: string;
  username: string;
  openedAt: string;
  closedAt: string | null;
  fund: string;
  declared: string | null;
  difference: string | null;
};
export function CashSelector({
  request,
  value,
  onChange,
  disabled = false,
  local,
}: {
  request: RequestApi;
  value: string;
  onChange: (value: string, till?: Till) => void;
  disabled?: boolean;
  local?: number;
}) {
  const [rows, setRows] = useState<Till[]>([]),
    [error, setError] = useState(""),
    [reload, setReload] = useState(0),
    [loading, setLoading] = useState(false);
  useEffect(() => {
    const abort = new AbortController();
    setLoading(true);
    setError("");
    request<Page<Till>>(
      "/caja/propias?state=open&pageSize=50" + (local ? `&local=${local}` : ""),
      { signal: abort.signal },
    )
      .then((result) => {
        if (!abort.signal.aborted) setRows(result.items);
      })
      .catch((f) => {
        if (!abort.signal.aborted) setError(f.message);
      })
      .finally(() => {
        if (!abort.signal.aborted) setLoading(false);
      });
    return () => abort.abort();
  }, [request, reload, local]);
  return (
    <div className="sales-cash-selector">
      <label>
        Caja para cobros o reintegros
        <select
          aria-label="Caja para cobros o reintegros"
          value={value}
          disabled={disabled || loading}
          onChange={(e) =>
            onChange(
              e.target.value,
              rows.find((r) => String(r.id) === e.target.value),
            )
          }
        >
          <option value="">Seleccionar caja propia</option>
          {rows.map((row) => (
            <option key={row.id} value={row.id}>
              Caja {row.id} · Local {row.local} · {row.username}
            </option>
          ))}
        </select>
      </label>
      <button
        type="button"
        disabled={disabled || loading}
        onClick={() => setReload((v) => v + 1)}
      >
        Actualizar cajas
      </button>
      {error && <p role="alert">{error}</p>}
      {!loading && !error && !rows.length && (
        <p className="field-hint">
          No tenés cajas abiertas{local ? ` en el local ${local}` : ""}. Abrí
          una desde Caja para registrar dinero.
        </p>
      )}
    </div>
  );
}
export function useSafeOperation(request: RequestApi) {
  const [pending, setPending] = useState<{
      path: string;
      body: unknown;
    } | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function run<T = any>(path: string, body: unknown): Promise<T | null> {
    const attempt = pending ?? { path, body };
    setPending(attempt);
    setBusy(true);
    setError("");
    try {
      const result = await request<T>(attempt.path, {
        method: "POST",
        body: JSON.stringify(attempt.body),
      });
      setPending(null);
      return result;
    } catch (f) {
      setError((f as Error).message);
      if (f instanceof ProductRequestError && f.status >= 400 && f.status < 500)
        setPending(null);
      return null;
    } finally {
      setBusy(false);
    }
  }
  return { run, busy, error, pending, frozen: busy || pending !== null };
}
export function OperationFeedback({
  operation,
}: {
  operation: ReturnType<typeof useSafeOperation>;
}) {
  return (
    <>
      {operation.error && <p role="alert">{operation.error}</p>}
      {operation.pending && !operation.busy && (
        <p role="status">
          La respuesta no está confirmada. Reintentá la misma operación para
          evitar duplicados y revisá el listado antes de abandonar esta
          pantalla.
        </p>
      )}
    </>
  );
}
export const exactCents = (value: string) => {
  const [a, b = "00"] = value.split(".");
  return BigInt(a) * 100n + BigInt(b.padEnd(2, "0"));
};
export const exactAmount = (value: bigint) =>
  `${value / 100n}.${String(value % 100n).padStart(2, "0")}`;
export const clientLine = (
  price: string,
  quantity: number,
  discount: string,
) => {
  const gross = exactCents(price) * BigInt(quantity),
    off = (gross * exactCents(discount || "0") + 5000n) / 10000n;
  return exactAmount(gross - off);
};
