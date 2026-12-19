// #==========# ZONA ORIGINAL CON BÚSQUEDA Y PAGINACIÓN #==========#
import { useEffect, useState } from "react";
import type { Page, RequestApi, Zone } from "./api";
export function ZonePicker({
  request,
  value,
  onChange,
  busy,
  required = true,
}: {
  request: RequestApi;
  value: Zone | null;
  onChange: (zone: Zone | null) => void;
  busy: boolean;
  required?: boolean;
}) {
  const [query, setQuery] = useState(""),
    [search, setSearch] = useState(""),
    [page, setPage] = useState(1),
    [reload, setReload] = useState(0);
  const [result, setResult] = useState<Page<Zone>>({
    items: [],
    total: 0,
    page: 1,
    pageSize: 10,
  });
  const [loading, setLoading] = useState(true),
    [error, setError] = useState("");
  useEffect(() => {
    const abort = new AbortController();
    setLoading(true);
    setError("");
    request<Page<Zone>>(
      `/zonas?search=${encodeURIComponent(search)}&page=${page}`,
      { signal: abort.signal },
    )
      .then((data) => {
        if (!abort.signal.aborted) setResult(data);
      })
      .catch((failure) => {
        if (!abort.signal.aborted) setError(failure.message);
      })
      .finally(() => {
        if (!abort.signal.aborted) setLoading(false);
      });
    return () => abort.abort();
  }, [request, search, page, reload]);
  return (
    <fieldset className="client-zone-picker" disabled={busy}>
      <legend>Zona</legend>
      <div className="admin-toolbar">
        <label>
          Buscar zona
          <input
            value={query}
            maxLength={50}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <button
          type="button"
          onClick={() => {
            setSearch(query);
            setPage(1);
            setReload((v) => v + 1);
          }}
        >
          Buscar zona
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      <label>
        Zona seleccionada
        <select
          aria-label="Zona seleccionada"
          value={value?.id ?? ""}
          required={required}
          disabled={loading || busy}
          onChange={(e) => {
            if (!e.target.value) {
              onChange(null);
              return;
            }
            const row = result.items.find(
              (item) => item.id === Number(e.target.value),
            );
            if (row) onChange(row);
          }}
        >
          <option value="">
            {required ? "Elegí una zona" : "Todas las zonas"}
          </option>
          {value && !result.items.some((row) => row.id === value.id) && (
            <option value={value.id}>{value.description} (seleccionada)</option>
          )}
          {result.items.map((row) => (
            <option key={row.id} value={row.id}>
              {row.description}
            </option>
          ))}
        </select>
      </label>
      <p className="field-hint">
        {loading
          ? "Buscando zonas…"
          : result.total
            ? `${result.total} zonas encontradas`
            : "Creá una zona desde la pestaña Zonas para poder asignarla al cliente."}
      </p>
      <div className="admin-pagination">
        <button
          type="button"
          disabled={loading || page <= 1}
          onClick={() => setPage((v) => v - 1)}
        >
          Zonas anteriores
        </button>
        <span>
          Página {page} de {Math.max(1, Math.ceil(result.total / 10))}
        </span>
        <button
          type="button"
          disabled={loading || page * 10 >= result.total}
          onClick={() => setPage((v) => v + 1)}
        >
          Más zonas
        </button>
      </div>
    </fieldset>
  );
}
