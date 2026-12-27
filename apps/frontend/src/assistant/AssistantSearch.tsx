// #==========# COINCIDENCIAS AL ESCRIBIR, CON SELECCIÓN POR TECLADO #==========#
import { useEffect, useId, useState } from "react";
import type { RequestApi } from "../products/api";
import type { AssistantView, SearchBy } from "./types";
type Suggestion = {
  id: number;
  name: string;
  code?: string;
  cuit?: string | null;
  zone?: string;
  active: boolean;
};
export function AssistantSearch({
  request,
  view,
  busy,
  value,
  setValue,
  searchBy,
  setSearchBy,
  onSearch,
  onChoose,
}: {
  request: RequestApi;
  view: AssistantView;
  busy: boolean;
  value: string;
  setValue: (v: string) => void;
  searchBy: SearchBy;
  setSearchBy: (v: SearchBy) => void;
  onSearch: () => void;
  onChoose: (item: Suggestion) => void;
}) {
  const inputId = useId(),
    listId = useId(),
    hintId = useId();
  const product = view.step === "await-product";
  const [open, setOpen] = useState(false),
    [items, setItems] = useState<Suggestion[]>([]),
    [loading, setLoading] = useState(false),
    [error, setError] = useState(""),
    [active, setActive] = useState(-1);
  useEffect(() => {
    setItems([]);
    setActive(-1);
    setError("");
    if (!open || busy) {
      setLoading(false);
      return;
    }
    const abort = new AbortController();
    setLoading(true);
    const timer = setTimeout(() => {
      const query = new URLSearchParams({
        version: String(view.version),
        value,
        ...(!product ? { searchBy } : {}),
      });
      void request<{ items: Suggestion[] }>(
        `/asistente/conversaciones/${view.id}/sugerencias?${query}`,
        { signal: abort.signal },
      )
        .then((data) => {
          if (!abort.signal.aborted) setItems(data.items);
        })
        .catch((e) => {
          if (!abort.signal.aborted)
            setError(
              e instanceof Error
                ? e.message
                : "No se pudieron cargar las coincidencias.",
            );
        })
        .finally(() => {
          if (!abort.signal.aborted) setLoading(false);
        });
    }, 250);
    return () => {
      clearTimeout(timer);
      abort.abort();
    };
  }, [request, view.id, view.version, product, searchBy, value, open, busy]);
  function choose(item: Suggestion) {
    setOpen(false);
    setActive(-1);
    onChoose(item);
  }
  return (
    <form
      className="assistant-search"
      onSubmit={(e) => {
        e.preventDefault();
        setOpen(false);
        onSearch();
      }}
    >
      <fieldset disabled={busy}>
        {!product && (
          <label>
            Buscar por
            <select
              value={searchBy}
              onChange={(e) => {
                setSearchBy(e.target.value as SearchBy);
                setValue("");
                setOpen(false);
              }}
            >
              <option value="cuit">CUIT</option>
              <option value="name">Nombre</option>
            </select>
          </label>
        )}
        <div
          className="assistant-combobox"
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null))
              setOpen(false);
          }}
        >
          <label htmlFor={inputId}>
            {product
              ? "Código o nombre del producto"
              : searchBy === "cuit"
                ? "CUIT del cliente"
                : "Nombre del cliente"}
          </label>
          <input
            id={inputId}
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={open}
            aria-controls={open ? listId : undefined}
            aria-activedescendant={
              open && active >= 0 && items[active]
                ? `${listId}-${active}`
                : undefined
            }
            aria-describedby={hintId}
            value={value}
            maxLength={100}
            required
            autoFocus
            autoComplete="off"
            onFocus={() => setOpen(true)}
            onClick={() => setOpen(true)}
            onChange={(e) => {
              setValue(e.target.value);
              setItems([]);
              setActive(-1);
              setOpen(true);
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                e.preventDefault();
                setOpen(true);
                if (items.length)
                  setActive((i) =>
                    e.key === "ArrowDown"
                      ? (i + 1) % items.length
                      : i <= 0
                        ? items.length - 1
                        : i - 1,
                  );
              } else if (e.key === "Escape" && open) {
                e.preventDefault();
                e.stopPropagation();
                setOpen(false);
              } else if (
                e.key === "Enter" &&
                open &&
                active >= 0 &&
                items[active]
              ) {
                e.preventDefault();
                choose(items[active]);
              }
            }}
          />
          {open && (
            <div className="assistant-suggestions">
              <ul
                id={listId}
                role="listbox"
                aria-label={
                  product ? "Productos encontrados" : "Clientes encontrados"
                }
              >
                {items.map((item, index) => (
                  <li key={item.id} role="presentation">
                    <button
                      type="button"
                      role="option"
                      id={`${listId}-${index}`}
                      tabIndex={-1}
                      aria-selected={active === index}
                      onMouseDown={(e) => e.preventDefault()}
                      onMouseEnter={() => setActive(index)}
                      onClick={() => choose(item)}
                    >
                      <strong>{item.name}</strong>
                      <span>
                        {product
                          ? `Código: ${item.code}`
                          : `CUIT: ${item.cuit ?? "Sin CUIT"} · ${item.zone}`}
                        {!item.active && " · Dado de baja"}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
              <p role="status">
                {loading
                  ? "Buscando coincidencias…"
                  : error ||
                    (!items.length
                      ? "No hay coincidencias."
                      : "Hasta 8 coincidencias. Escribí más para afinar la búsqueda.")}
              </p>
            </div>
          )}
        </div>
        <small id={hintId}>
          {product
            ? "Elegí un producto de la lista o ingresá su código y pulsá Buscar."
            : "Elegí un cliente de la lista o pulsá Buscar para ver todas las coincidencias."}{" "}
          Podés usar las flechas y Enter.
        </small>
        <button type="submit">
          <strong>Buscar</strong>
        </button>
      </fieldset>
    </form>
  );
}
