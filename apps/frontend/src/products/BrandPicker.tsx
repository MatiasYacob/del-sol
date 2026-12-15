// #==========# MARCAS BUSCABLES SIN LIMITAR AL PRIMER LOTE #==========#
import { useEffect, useState } from "react";
import type { Brand, Page, RequestApi } from "./api";

export function BrandPicker({
  request,
  selected,
  onChange,
  busy,
}: {
  request: RequestApi;
  selected: Brand | null;
  onChange: (brand: Brand) => void;
  busy: boolean;
}) {
  const [query, setQuery] = useState(""),
    [search, setSearch] = useState("");
  const [page, setPage] = useState(1),
    [loading, setLoading] = useState(false),
    [error, setError] = useState("");
  const [result, setResult] = useState<Page<Brand>>({
    items: [],
    total: 0,
    page: 1,
    pageSize: 10,
  });
  const [reload, setReload] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    request<Page<Brand>>(
      `/marcas?search=${encodeURIComponent(search)}&page=${page}`,
      { signal: controller.signal },
    )
      .then((data) => {
        if (!controller.signal.aborted) setResult(data);
      })
      .catch((failure) => {
        if (!controller.signal.aborted) setError(failure.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [request, search, page, reload]);
  return (
    <fieldset className="product-brand-picker" disabled={busy}>
      <legend>Marca del producto</legend>
      <div className="admin-toolbar">
        <label>
          Buscar marca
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
          Buscar marca
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      <label>
        Marca
        <select
          aria-label="Marca del producto"
          required
          value={selected?.id ?? ""}
          disabled={loading || busy}
          onChange={(e) => {
            const brand = result.items.find(
              (item) => item.id === Number(e.target.value),
            );
            if (brand) onChange(brand);
          }}
        >
          <option value="">Elegí una marca</option>
          {selected &&
            !result.items.some((item) => item.id === selected.id) && (
              <option value={selected.id}>
                {selected.description ?? `Marca #${selected.id}`} (seleccionada)
              </option>
            )}
          {result.items.map((item) => (
            <option value={item.id} key={item.id}>
              {item.description ?? `Marca #${item.id}`}
            </option>
          ))}
        </select>
      </label>
      <p className="field-hint">
        {loading
          ? "Buscando marcas…"
          : result.total
            ? `${result.total} marcas encontradas`
            : "Todavía no hay marcas para esta búsqueda. Podés crearlas desde la pestaña Marcas."}
      </p>
      <div className="admin-pagination">
        <button
          type="button"
          disabled={loading || page <= 1}
          onClick={() => setPage((v) => v - 1)}
        >
          Marcas anteriores
        </button>
        <span>
          Página {page} de {Math.max(1, Math.ceil(result.total / 10))}
        </span>
        <button
          type="button"
          disabled={loading || page * 10 >= result.total}
          onClick={() => setPage((v) => v + 1)}
        >
          Más marcas
        </button>
      </div>
    </fieldset>
  );
}
