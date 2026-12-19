import { useEffect, useState } from "react";
import type { RequestApi } from "../products/api";
export type BusinessFilter = {
  search: string;
  from: string;
  to: string;
  local: string;
  user: string;
  state: string;
};
export const EMPTY_BUSINESS: BusinessFilter = {
  search: "",
  from: "",
  to: "",
  local: "",
  user: "",
  state: "all",
};
export const argentinaToday = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Argentina/Buenos_Aires",
  }).format(new Date());
export function queryString(filters: BusinessFilter, page: number) {
  const q = new URLSearchParams({ page: String(page), pageSize: "10" });
  Object.entries(filters).forEach(([key, value]) => {
    if (value !== "") q.set(key, value);
  });
  return q.toString();
}
export function BusinessFilters({
  request,
  initial = EMPTY_BUSINESS,
  onApply,
  cash = false,
}: {
  request: RequestApi;
  initial?: BusinessFilter;
  onApply: (filters: BusinessFilter) => void;
  cash?: boolean;
}) {
  const [draft, setDraft] = useState(initial),
    [options, setOptions] = useState<{
      locals: number[];
      users: { id: number; name: string }[];
    }>({ locals: [], users: [] }),
    [error, setError] = useState("");
  useEffect(() => {
    const abort = new AbortController();
    request<typeof options>("/ventas-minoristas/opciones", {
      signal: abort.signal,
    })
      .then((data) => {
        if (!abort.signal.aborted) setOptions(data);
      })
      .catch((f) => {
        if (!abort.signal.aborted) setError(f.message);
      });
    return () => abort.abort();
  }, [request]);
  return (
    <form
      className="clients-filters"
      onSubmit={(e) => {
        e.preventDefault();
        onApply({ ...draft });
      }}
    >
      <label>
        Buscar
        <input
          value={draft.search}
          maxLength={100}
          onChange={(e) => setDraft((v) => ({ ...v, search: e.target.value }))}
        />
      </label>
      <label>
        Desde
        <input
          type="date"
          value={draft.from}
          onChange={(e) => setDraft((v) => ({ ...v, from: e.target.value }))}
        />
      </label>
      <label>
        Hasta
        <input
          type="date"
          value={draft.to}
          onChange={(e) => setDraft((v) => ({ ...v, to: e.target.value }))}
        />
      </label>
      <label>
        Local
        <select
          aria-label="Local del filtro"
          value={draft.local}
          onChange={(e) => setDraft((v) => ({ ...v, local: e.target.value }))}
        >
          <option value="">Todos</option>
          {options.locals.map((local) => (
            <option key={local} value={local}>
              Local {local}
            </option>
          ))}
        </select>
      </label>
      <label>
        Usuario
        <select
          aria-label="Usuario del filtro"
          value={draft.user}
          onChange={(e) => setDraft((v) => ({ ...v, user: e.target.value }))}
        >
          <option value="">Todos</option>
          {options.users.map((user) => (
            <option key={user.id} value={user.id}>
              {user.name}
            </option>
          ))}
        </select>
      </label>
      {cash && (
        <label>
          Estado de caja
          <select
            aria-label="Estado de caja"
            value={draft.state}
            onChange={(e) => setDraft((v) => ({ ...v, state: e.target.value }))}
          >
            <option value="all">Todas</option>
            <option value="open">Abiertas</option>
            <option value="closed">Cerradas</option>
          </select>
        </label>
      )}
      {error && <p role="alert">{error}</p>}
      <div className="admin-actions">
        <button type="submit">
          <strong>Aplicar filtros</strong>
        </button>
        <button
          type="button"
          onClick={() => {
            setDraft(EMPTY_BUSINESS);
            onApply({ ...EMPTY_BUSINESS });
          }}
        >
          Limpiar filtros
        </button>
      </div>
    </form>
  );
}
