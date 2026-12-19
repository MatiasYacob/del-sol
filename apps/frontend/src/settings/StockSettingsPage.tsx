// #==========# CONFIGURACIÓN GLOBAL EXCLUSIVA DEL ADMINISTRADOR #==========#
import { useEffect, useState } from "react";
import type { RequestApi } from "../products/api";
export type StockMode = { enabled: boolean; version: number };
export function StockSettingsPage({ request }: { request: RequestApi }) {
  const [mode, setMode] = useState<StockMode | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [refresh, setRefresh] = useState(0);
  useEffect(() => {
    const abort = new AbortController();
    setMode(null);
    setError("");
    request<StockMode>("/configuracion/stock", { signal: abort.signal })
      .then((value) => {
        if (!abort.signal.aborted) setMode(value);
      })
      .catch((f) => {
        if (!abort.signal.aborted) setError(f.message);
      });
    return () => abort.abort();
  }, [request, refresh]);
  async function toggle() {
    if (!mode || busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await request<StockMode>("/configuracion/stock", {
        method: "PATCH",
        body: JSON.stringify({
          enabled: !mode.enabled,
          expectedVersion: mode.version,
        }),
      });
      setMode(result);
      setNotice(
        result.enabled
          ? "Control de stock activado."
          : "Control de stock desactivado. Las operaciones no modificarán las existencias.",
      );
    } catch (f) {
      setError((f as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section
      className="administration"
      aria-label="Configuración del control de stock"
    >
      <h2>Control de stock</h2>
      <p>
        Esta opción se aplica a todos los usuarios y locales y se conserva al
        reiniciar el sistema.
      </p>
      <p>
        Desactivado: las ventas minoristas y mayoristas no exigen existencias ni
        descuentan unidades. Las devoluciones y correcciones tampoco mueven
        stock. Los ingresos, egresos y cambios de mínimo manuales quedan
        bloqueados. Los productos y precios, cobros, cuentas corrientes y caja
        siguen funcionando.
      </p>
      <p>
        Las existencias quedan congeladas. Antes de volver a trabajar con
        control, revisá y ajustá el inventario: las operaciones realizadas sin
        control no se reconstruyen automáticamente ni reponen unidades al
        devolverlas.
      </p>
      {error && <p role="alert">{error}</p>}
      {!mode && !error && <p role="status">Consultando configuración…</p>}
      {mode && (
        <>
          <p>
            <strong>
              Estado actual: {mode.enabled ? "Activado" : "Desactivado"}
            </strong>
          </p>
          <button
            className="admin-primary"
            type="button"
            disabled={busy}
            aria-busy={busy}
            onClick={() => void toggle()}
          >
            <strong>
              {busy
                ? "Guardando…"
                : mode.enabled
                  ? "Desactivar control de stock"
                  : "Activar control de stock"}
            </strong>
          </button>
        </>
      )}
      {notice && (
        <p role="status">
          <strong>{notice}</strong>
        </p>
      )}
      <button
        type="button"
        disabled={busy}
        onClick={() => setRefresh((v) => v + 1)}
      >
        Actualizar configuración
      </button>
    </section>
  );
}
