import { Modal } from "../components/Modal";
// #==========# CATÁLOGO, MARCAS, STOCK POR LOCAL E HISTORIAL #==========#
import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { eventDate, price, useProductsApi } from "./api";
import type { Brand, Movement, Page, Product, Stock } from "./api";
import {
  BrandForm,
  MinimumForm,
  MovementForm,
  ProductForm,
} from "./ProductForms";
import type { MovementTarget } from "./ProductForms";
import "../administration/administration.css";
import "./products.css";

type Tab = "products" | "stock" | "brands" | "movements";
type Editor =
  | { kind: "product"; value: Product | null }
  | { kind: "brand"; value: Brand | null }
  | { kind: "minimum"; value: Stock }
  | { kind: "move"; value: MovementTarget };
const EMPTY = {
  search: "",
  brand: "",
  active: "true",
  local: "",
  level: "all",
  user: "",
  from: "",
  to: "",
  action: "",
};
const TABS: [Tab, string][] = [
  ["products", "Productos"],
  ["stock", "Stock por local"],
  ["brands", "Marcas"],
  ["movements", "Movimientos"],
];
export function ProductsPage({
  csrfToken,
  onUnauthorized,
}: {
  csrfToken: string;
  onUnauthorized: () => void;
}) {
  const request = useProductsApi(csrfToken, onUnauthorized);
  const [tab, setTab] = useState<Tab>("products");
  const [loadedTab, setLoadedTab] = useState<Tab | null>(null);
  const [draft, setDraft] = useState(EMPTY),
    [filters, setFilters] = useState(EMPTY);
  const [page, setPage] = useState(1),
    [reload, setReload] = useState(0);
  const [result, setResult] = useState<
    Page<Product | Stock | Brand | Movement>
  >({ items: [], total: 0, page: 1, pageSize: 10 });
  const [locals, setLocals] = useState<number[]>([]),
    [optionsError, setOptionsError] = useState("");
  const [editor, setEditor] = useState<Editor | null>(null);
  const [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false);
  const [error, setError] = useState(""),
    [editorError, setEditorError] = useState(""),
    [notice, setNotice] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    setOptionsError("");
    request<{ locals: number[] }>("/productos/opciones", {
      signal: controller.signal,
    })
      .then((data) => {
        if (!controller.signal.aborted) setLocals(data.locals);
      })
      .catch((failure) => {
        if (!controller.signal.aborted) setOptionsError(failure.message);
      });
    return () => controller.abort();
  }, [request, reload]);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    const common = {
      search: filters.search,
      page: String(page),
      pageSize: "10",
    };
    const query =
      tab === "products"
        ? { ...common, brand: filters.brand, active: filters.active }
        : tab === "stock"
          ? {
              ...common,
              local: filters.local,
              level: filters.level,
              active: filters.active,
            }
          : tab === "movements"
            ? {
                ...common,
                local: filters.local,
                user: filters.user,
                from: filters.from,
                to: filters.to,
                action: filters.action,
              }
            : common;
    const path =
      tab === "products"
        ? "/productos"
        : tab === "stock"
          ? "/stock"
          : tab === "brands"
            ? "/marcas"
            : "/stock/movimientos";
    request<Page<Product | Stock | Brand | Movement>>(
      path + "?" + new URLSearchParams(query),
      { signal: controller.signal },
    )
      .then((data) => {
        if (controller.signal.aborted) return;
        if (!data.items.length && data.total > 0 && page > 1)
          setPage(Math.ceil(data.total / 10));
        else {
          setResult(data);
          setLoadedTab(tab);
        }
      })
      .catch((failure) => {
        if (!controller.signal.aborted) setError(failure.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [request, tab, filters, page, reload]);
  useEffect(() => {
    if (editor) heading.current?.focus();
  }, [editor]);

  function open(value: Editor, button: HTMLButtonElement) {
    setEditorError("");
    opener.current = button;
    setEditor(value);
    setError("");
    setNotice("");
  }
  function close() {
    setEditorError("");
    setEditor(null);
    opener.current?.focus();
  }
  async function mutate(
    path: string,
    method: string,
    body: unknown,
    message: string,
  ) {
    setBusy(true);
    setEditorError("");
    setError("");
    setNotice("");
    try {
      await request(path, { method, body: JSON.stringify(body) });
      setNotice(message);
      close();
      setReload((value) => value + 1);
    } catch (failure) {
      if (editor) setEditorError((failure as Error).message);
      else setError((failure as Error).message);
      throw failure;
    } finally {
      setBusy(false);
    }
  }
  function apply(event: FormEvent) {
    event.preventDefault();
    close();
    setFilters({ ...draft });
    setPage(1);
  }
  function field(key: keyof typeof EMPTY, value: string) {
    setDraft((current) => ({ ...current, [key]: value }));
  }
  function changeTab(value: Tab) {
    close();
    setTab(value);
    setLoading(true);
    setPage(1);
    setDraft(EMPTY);
    setFilters({ ...EMPTY });
    setNotice("");
  }
  const editorContent = editor ? (
    <section className="admin-editor" aria-labelledby="product-editor-heading">
      <h2 tabIndex={-1} ref={heading} id="product-editor-heading">
        {editor.kind === "product"
          ? editor.value
            ? "Editar producto"
            : "Nuevo producto"
          : editor.kind === "brand"
            ? editor.value
              ? "Editar marca"
              : "Nueva marca"
            : editor.kind === "minimum"
              ? "Editar mínimo"
              : "Registrar movimiento"}
      </h2>
      {editorError && <p role="alert">{editorError}</p>}
      {editor.kind === "product" && (
        <ProductForm
          key={editor.value?.id ?? "new"}
          product={editor.value}
          request={request}
          busy={busy}
          cancel={close}
          save={(body) =>
            mutate(
              "/productos" + (editor.value ? "/" + editor.value.id : ""),
              editor.value ? "PATCH" : "POST",
              body,
              "Producto guardado correctamente.",
            )
          }
        />
      )}
      {editor.kind === "brand" && (
        <BrandForm
          key={editor.value?.id ?? "new"}
          brand={editor.value}
          busy={busy}
          cancel={close}
          save={(body) =>
            mutate(
              "/marcas" + (editor.value ? "/" + editor.value.id : ""),
              editor.value ? "PATCH" : "POST",
              body,
              "Marca guardada correctamente.",
            )
          }
        />
      )}
      {editor.kind === "minimum" && (
        <MinimumForm
          key={editor.value.id}
          row={editor.value}
          busy={busy}
          cancel={close}
          save={(body) =>
            mutate(
              `/stock/${editor.value.id}/minimo`,
              "PATCH",
              body,
              "Stock mínimo actualizado.",
            )
          }
        />
      )}
      {editor.kind === "move" && (
        <MovementForm
          key={`${editor.value.productId}-${editor.value.local ?? "any"}`}
          target={editor.value}
          locals={locals}
          busy={busy}
          cancel={close}
          save={(body) =>
            mutate(
              "/stock/movimientos",
              "POST",
              body,
              "Movimiento confirmado. Stock actualizado.",
            )
          }
        />
      )}
    </section>
  ) : null;
  const pages = Math.max(1, Math.ceil(result.total / 10));
  const isLoading = loading || (loadedTab !== tab && !error);

  return (
    <section
      className="administration products"
      aria-label="Gestión de productos y stock"
    >
      <div className="admin-tabs" aria-label="Secciones de productos">
        {TABS.map(([id, name]) => (
          <button
            key={id}
            aria-pressed={tab === id}
            disabled={busy}
            onClick={() => changeTab(id)}
          >
            {name}
          </button>
        ))}
      </div>
      <p className="admin-description">
        Catálogo compartido y existencias separadas por local. Los movimientos
        se confirman con motivo y quedan registrados en el historial.
      </p>
      {optionsError && (
        <p role="alert">
          {optionsError}{" "}
          <button onClick={() => setReload((value) => value + 1)}>
            Reintentar opciones
          </button>
        </p>
      )}
      <div className="admin-list-heading">
        <h2>{TABS.find(([key]) => key === tab)?.[1]}</h2>
        <div className="admin-actions">
          {tab === "products" && (
            <button
              className="admin-primary"
              disabled={busy || !locals.length}
              onClick={(e) =>
                open({ kind: "product", value: null }, e.currentTarget)
              }
            >
              Nuevo producto
            </button>
          )}
          {tab === "brands" && (
            <button
              className="admin-primary"
              disabled={busy}
              onClick={(e) =>
                open({ kind: "brand", value: null }, e.currentTarget)
              }
            >
              Nueva marca
            </button>
          )}
          <button
            disabled={isLoading || busy}
            onClick={() => setReload((value) => value + 1)}
          >
            Actualizar listado
          </button>
        </div>
      </div>
      <form className="products-filters" onSubmit={apply}>
        <label>
          {tab === "brands" ? "Buscar marca" : "Buscar código o producto"}
          <input
            value={draft.search}
            maxLength={tab === "brands" ? 50 : 100}
            onChange={(e) => field("search", e.target.value)}
          />
        </label>
        {tab === "products" && (
          <label>
            Marca (nombre)
            <input
              value={draft.brand}
              maxLength={50}
              onChange={(e) => field("brand", e.target.value)}
            />
          </label>
        )}
        {(tab === "products" || tab === "stock") && (
          <label>
            Estado del producto
            <select
              aria-label="Estado del producto"
              value={draft.active}
              onChange={(e) => field("active", e.target.value)}
            >
              <option value="true">Activos</option>
              <option value="false">Dados de baja</option>
              <option value="all">Todos</option>
            </select>
          </label>
        )}
        {(tab === "stock" || tab === "movements") && (
          <label>
            Local
            <select
              aria-label="Local"
              value={draft.local}
              onChange={(e) => field("local", e.target.value)}
            >
              <option value="">Todos los locales</option>
              {locals.map((value) => (
                <option key={value} value={value}>
                  Local {value}
                </option>
              ))}
            </select>
          </label>
        )}
        {tab === "stock" && (
          <label>
            Nivel de stock
            <select
              aria-label="Nivel de stock"
              value={draft.level}
              onChange={(e) => field("level", e.target.value)}
            >
              <option value="all">Todos los niveles</option>
              <option value="low">Por debajo del mínimo</option>
              <option value="out">Agotados</option>
            </select>
          </label>
        )}
        {tab === "movements" && (
          <>
            <label>
              Usuario que realizó la acción
              <input
                value={draft.user}
                maxLength={50}
                onChange={(e) => field("user", e.target.value)}
              />
            </label>
            <label>
              Desde
              <input
                type="date"
                min="2000-01-01"
                max="2100-12-31"
                value={draft.from}
                onChange={(e) => field("from", e.target.value)}
              />
            </label>
            <label>
              Hasta
              <input
                type="date"
                min={draft.from || "2000-01-01"}
                max="2100-12-31"
                value={draft.to}
                onChange={(e) => field("to", e.target.value)}
              />
            </label>
            <label>
              Actividad
              <select
                aria-label="Actividad de stock"
                value={draft.action}
                onChange={(e) => field("action", e.target.value)}
              >
                <option value="">Todas</option>
                <option value="ingreso">Ingreso</option>
                <option value="egreso">Egreso</option>
                <option value="editar">Cambio de mínimo</option>
              </select>
            </label>
          </>
        )}
        <div className="admin-actions">
          <button type="submit" className="admin-primary" disabled={busy}>
            Buscar
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              close();
              setDraft(EMPTY);
              setFilters({ ...EMPTY });
              setPage(1);
            }}
          >
            Limpiar filtros
          </button>
        </div>
      </form>
      {notice && (
        <p className="admin-success" role="status">
          {notice}
        </p>
      )}
      {error && (
        <div role="alert" className="admin-error">
          <p>{error}</p>
          {!editor && (
            <button onClick={() => setReload((value) => value + 1)}>
              Reintentar consulta
            </button>
          )}
        </div>
      )}
      {editor && (
        <Modal
          label={
            editor.kind === "product"
              ? editor.value
                ? "Editar producto"
                : "Nuevo producto"
              : editor.kind === "brand"
                ? editor.value
                  ? "Editar marca"
                  : "Nueva marca"
                : editor.kind === "minimum"
                  ? "Editar mínimo"
                  : "Registrar movimiento"
          }
          onClose={close}
          busy={busy}
        >
          {editorContent}
        </Modal>
      )}
      {isLoading && <p role="status">Cargando listado…</p>}
      {!isLoading && !error && (
        <>
          <p role="status">
            {result.total} registros encontrados
            {tab === "movements" ? " · Hora de Argentina (UTC−03:00)" : ""}
          </p>
          {!result.items.length ? (
            <div className="workspace-notice">
              <h3>No hay registros para esta consulta</h3>
              <p>
                {tab === "products"
                  ? "Creá una marca y luego tu primer producto, o probá otros filtros."
                  : tab === "movements"
                    ? "Los movimientos aparecerán cuando registres ingresos, egresos o cambios de mínimo."
                    : "Probá otros filtros o registrá nuevos datos."}
              </p>
            </div>
          ) : (
            <div
              className="products-table-wrap"
              tabIndex={0}
              aria-label="Listado con desplazamiento horizontal"
            >
              <table className="products-table">
                <thead>
                  <tr>
                    {(tab === "products"
                      ? [
                          "Código",
                          "Producto",
                          "Marca",
                          "Minorista",
                          "Mayorista",
                          "Compra",
                          "Estado",
                          "Acciones",
                        ]
                      : tab === "stock"
                        ? [
                            "Producto",
                            "Local",
                            "Existencias",
                            "Mínimo",
                            "Nivel",
                            "Acciones",
                          ]
                        : tab === "brands"
                          ? ["ID", "Marca", "Acciones"]
                          : [
                              "Fecha y hora",
                              "Usuario",
                              "Producto",
                              "Local",
                              "Actividad",
                              "Cantidad",
                              "Antes → después",
                              "Motivo",
                            ]
                    ).map((label) => (
                      <th key={label} scope="col">
                        {label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {tab === "products" &&
                    (result.items as Product[]).map((row) => (
                      <tr key={row.id}>
                        <th scope="row">{row.code}</th>
                        <td>{row.name}</td>
                        <td>{row.brand ?? "Sin descripción"}</td>
                        <td className="product-price">
                          {price(row.retailPrice)}
                        </td>
                        <td className="product-price">
                          {price(row.wholesalePrice)}
                        </td>
                        <td className="product-price">
                          {price(row.purchasePrice)}
                        </td>
                        <td>{row.active ? "Activo" : "Baja"}</td>
                        <td>
                          <div className="admin-row-actions">
                            <button
                              disabled={busy}
                              onClick={(e) =>
                                open(
                                  { kind: "product", value: row },
                                  e.currentTarget,
                                )
                              }
                              aria-label={`Editar producto ${row.code}`}
                            >
                              Editar
                            </button>
                            <button
                              disabled={busy || !row.active || !locals.length}
                              onClick={(e) =>
                                open(
                                  {
                                    kind: "move",
                                    value: {
                                      productId: row.id,
                                      code: row.code,
                                      name: row.name,
                                    },
                                  },
                                  e.currentTarget,
                                )
                              }
                              aria-label={`Registrar movimiento de ${row.code}`}
                            >
                              Movimiento
                            </button>
                            <button
                              disabled={busy}
                              onClick={() => {
                                if (
                                  window.confirm(
                                    `${row.active ? "Dar de baja" : "Reactivar"} ${row.code} · ${row.name}?${row.active ? " Se comprobará que no tenga stock." : ""}`,
                                  )
                                )
                                  void mutate(
                                    `/productos/${row.id}/status`,
                                    "PATCH",
                                    { active: !row.active },
                                    row.active
                                      ? "Producto dado de baja."
                                      : "Producto reactivado.",
                                  ).catch(() => {});
                              }}
                              aria-label={`${row.active ? "Dar de baja" : "Reactivar"} producto ${row.code}`}
                            >
                              {row.active ? "Dar de baja" : "Reactivar"}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  {tab === "stock" &&
                    (result.items as Stock[]).map((row) => (
                      <tr key={row.id}>
                        <th scope="row">
                          {row.code}
                          <small>
                            {row.name}
                            {!row.active ? " · Baja" : ""}
                          </small>
                        </th>
                        <td>Local {row.local}</td>
                        <td>{row.stock}</td>
                        <td>{row.minimum}</td>
                        <td>
                          <span
                            className={
                              row.stock === 0
                                ? "stock-out"
                                : row.stock < row.minimum
                                  ? "stock-low"
                                  : "stock-ok"
                            }
                          >
                            {row.stock === 0
                              ? "Agotado"
                              : row.stock < row.minimum
                                ? "Bajo mínimo"
                                : "Disponible"}
                          </span>
                        </td>
                        <td>
                          <div className="admin-row-actions">
                            <button
                              disabled={
                                busy ||
                                !row.active ||
                                !locals.includes(row.local)
                              }
                              aria-label={`Movimiento de ${row.code} en local ${row.local}`}
                              onClick={(e) =>
                                open(
                                  { kind: "move", value: row },
                                  e.currentTarget,
                                )
                              }
                            >
                              Movimiento
                            </button>
                            <button
                              disabled={busy || !locals.includes(row.local)}
                              aria-label={`Editar mínimo de ${row.code} en local ${row.local}`}
                              onClick={(e) =>
                                open(
                                  { kind: "minimum", value: row },
                                  e.currentTarget,
                                )
                              }
                            >
                              Editar mínimo
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  {tab === "brands" &&
                    (result.items as Brand[]).map((row) => (
                      <tr key={row.id}>
                        <td>{row.id}</td>
                        <th scope="row">
                          {row.description ?? "Sin descripción"}
                        </th>
                        <td>
                          <button
                            disabled={busy}
                            aria-label={`Editar marca ${row.description ?? row.id}`}
                            onClick={(e) =>
                              open(
                                { kind: "brand", value: row },
                                e.currentTarget,
                              )
                            }
                          >
                            Editar
                          </button>
                        </td>
                      </tr>
                    ))}
                  {tab === "movements" &&
                    (result.items as Movement[]).map((row) => (
                      <tr key={row.id}>
                        <td>
                          <time dateTime={row.occurredAt}>
                            {eventDate(row.occurredAt)}
                          </time>
                        </td>
                        <td>{row.actorName}</td>
                        <th scope="row">
                          {row.detail.after?.code}
                          <small>{row.detail.after?.name}</small>
                        </th>
                        <td>Local {row.detail.after?.local}</td>
                        <td>
                          {row.action === "ingreso"
                            ? "Ingreso"
                            : row.action === "egreso"
                              ? "Egreso"
                              : "Cambio de mínimo"}
                        </td>
                        <td>{row.detail.after?.quantity ?? "—"}</td>
                        <td>
                          {row.action === "editar"
                            ? `${row.detail.before?.minimum} → ${row.detail.after?.minimum} (mínimo)`
                            : `${row.detail.before?.stock} → ${row.detail.after?.stock}`}
                        </td>
                        <td>
                          {row.detail.after?.reason ??
                            "Configuración de mínimo"}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="admin-pagination product-pagination">
            <button
              disabled={busy || page <= 1}
              onClick={() => {
                close();
                setPage((value) => value - 1);
              }}
            >
              Anterior
            </button>
            <span>
              Página {page} de {pages}
            </span>
            <button
              disabled={busy || page >= pages}
              onClick={() => {
                close();
                setPage((value) => value + 1);
              }}
            >
              Siguiente
            </button>
          </div>
        </>
      )}
    </section>
  );
}
