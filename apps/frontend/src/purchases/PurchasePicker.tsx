// #==========# BÚSQUEDA PAGINADA SIN CARGAR TODO EL CATÁLOGO #==========#
import { useEffect, useState } from "react";
import type { Page, RequestApi } from "../products/api";
export type Choice = {
  id: number;
  name?: string;
  code?: string;
  number?: string;
};
export function PurchasePicker({
  request,
  path,
  label,
  onSelect,
  disabled = false,
}: {
  request: RequestApi;
  path: string;
  label: string;
  onSelect: (value: Choice) => void;
  disabled?: boolean;
}) {
  const [draft, setDraft] = useState(""),
    [search, setSearch] = useState(""),
    [page, setPage] = useState(1),
    [rows, setRows] = useState<Page<Choice>>({
      items: [],
      total: 0,
      page: 1,
      pageSize: 10,
    }),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(false);
  useEffect(() => {
    const abort = new AbortController();
    setLoading(true);
    setError("");
    request<Page<Choice>>(
      `${path}${path.includes("?") ? "&" : "?"}search=${encodeURIComponent(search)}&page=${page}&pageSize=10`,
      { signal: abort.signal },
    )
      .then((r) => {
        if (!abort.signal.aborted) setRows(r);
      })
      .catch((e) => {
        if (!abort.signal.aborted) setError(e.message);
      })
      .finally(() => {
        if (!abort.signal.aborted) setLoading(false);
      });
    return () => abort.abort();
  }, [request, path, search, page]);
  return (
    <fieldset className="client-zone-picker" disabled={disabled}>
      <legend>{label}</legend>
      <label>
        Buscar {label.toLowerCase()}
        <input
          maxLength={100}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
        />
      </label>
      <button
        type="button"
        onClick={() => {
          setSearch(draft);
          setPage(1);
        }}
      >
        Buscar {label.toLowerCase()}
      </button>
      {loading ? (
        <p role="status">Buscando…</p>
      ) : (
        <>
          <label>
            {label} disponible
            <select
              aria-label={`${label} disponible`}
              value=""
              onChange={(e) => {
                const value = rows.items.find(
                  (r) => r.id === Number(e.target.value),
                );
                if (value) onSelect(value);
              }}
            >
              <option value="">Seleccionar…</option>
              {rows.items.map((r) => (
                <option key={r.id} value={r.id}>
                  {[r.code, r.name, r.number].filter(Boolean).join(" · ")}
                </option>
              ))}
            </select>
          </label>
          <div className="admin-actions">
            <button
              type="button"
              disabled={page === 1}
              onClick={() => setPage((v) => v - 1)}
            >
              Anteriores {label.toLowerCase()}
            </button>
            <span>
              Página {page} · {rows.total} resultados
            </span>
            <button
              type="button"
              disabled={page * 10 >= rows.total}
              onClick={() => setPage((v) => v + 1)}
            >
              Más {label.toLowerCase()}
            </button>
          </div>
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </fieldset>
  );
}
