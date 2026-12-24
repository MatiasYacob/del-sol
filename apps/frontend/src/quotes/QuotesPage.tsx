// #==========# HISTORIAL, DETALLE Y DOCUMENTO IMPRIMIBLE #==========#
import { useEffect, useState } from "react";
import { Modal } from "../components/Modal";
import { useProductsApi, price } from "../products/api";
import type { Page } from "../products/api";
import type { Quote } from "./api";
import { QUOTE_STATES, QUOTE_KINDS } from "./api";
import { QuoteForm, CancelQuote } from "./QuoteForm";
import "../administration/administration.css";
import "../products/products.css";
import "../clients/clients.css";
import "../sales/sales.css";
import "./quotes.css";
const EMPTY = { search: "", state: "all", kind: "all", from: "", to: "" };
export function QuotesPage({
  csrfToken,
  onUnauthorized,
}: {
  csrfToken: string;
  onUnauthorized: () => void;
}) {
  const request = useProductsApi(csrfToken, onUnauthorized),
    [draft, setDraft] = useState(EMPTY),
    [filters, setFilters] = useState(EMPTY),
    [page, setPage] = useState(1),
    [rows, setRows] = useState<Page<Quote>>({
      items: [],
      total: 0,
      page: 1,
      pageSize: 10,
    }),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [reload, setReload] = useState(0),
    [locals, setLocals] = useState<number[]>([]),
    [optionsError, setOptionsError] = useState("");
  const [selected, setSelected] = useState<number | null>(null),
    [quote, setQuote] = useState<Quote | null>(null),
    [detailLoading, setDetailLoading] = useState(false),
    [detailError, setDetailError] = useState(""),
    [editor, setEditor] = useState<{ quote: Quote | null } | null>(null),
    [cancelling, setCancelling] = useState(false),
    [printing, setPrinting] = useState(false);
  useEffect(() => {
    const abort = new AbortController();
    setOptionsError("");
    request<{ locals: number[] }>("/productos/opciones", {
      signal: abort.signal,
    })
      .then((r) => {
        if (!abort.signal.aborted) setLocals(r.locals);
      })
      .catch((e) => {
        if (!abort.signal.aborted) setOptionsError(e.message);
      });
    return () => abort.abort();
  }, [request, reload]);
  useEffect(() => {
    const abort = new AbortController();
    setLoading(true);
    setError("");
    request<Page<Quote>>(
      "/presupuestos?" +
        new URLSearchParams({ ...filters, page: String(page), pageSize: "10" }),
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
  }, [request, filters, page, reload]);
  useEffect(() => {
    if (selected === null) return;
    const abort = new AbortController();
    setDetailLoading(true);
    setDetailError("");
    request<Quote>(`/presupuestos/${selected}`, { signal: abort.signal })
      .then((r) => {
        if (!abort.signal.aborted) setQuote(r);
      })
      .catch((e) => {
        if (!abort.signal.aborted) setDetailError(e.message);
      })
      .finally(() => {
        if (!abort.signal.aborted) setDetailLoading(false);
      });
    return () => abort.abort();
  }, [request, selected, reload]);
  function saved(id: number, message: string) {
    setEditor(null);
    setCancelling(false);
    setNotice(message);
    setSelected(id);
    setReload((v) => v + 1);
  }
  function lines() {
    return (
      <div className="products-table-wrap">
        <table className="products-table">
          <thead>
            <tr>
              <th>Producto</th>
              <th>Cantidad</th>
              <th>Precio cotizado</th>
              <th>Bonificación %</th>
              <th>Importe</th>
            </tr>
          </thead>
          <tbody>
            {quote?.items.map((r) => (
              <tr key={r.id}>
                <th scope="row">
                  {r.code} · {r.name}
                </th>
                <td>{r.quantity}</td>
                <td>{price(r.unitPrice)}</td>
                <td>{r.discount}</td>
                <td>{price(r.total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }
  return (
    <section
      className="administration quotes"
      aria-label="Gestión de presupuestos"
    >
      <h2>Presupuestos</h2>
      <p>
        Cotizaciones minoristas y mayoristas, sin generar ventas, reservar stock
        ni modificar caja o cuentas corrientes.
      </p>
      <div className="admin-actions">
        <button
          className="admin-primary"
          disabled={!locals.length}
          onClick={() => {
            setNotice("");
            setEditor({ quote: null });
          }}
        >
          <strong>Nuevo presupuesto</strong>
        </button>
        <button onClick={() => setReload((v) => v + 1)}>
          Actualizar presupuestos
        </button>
      </div>
      {optionsError && <p role="alert">{optionsError}</p>}
      {notice && <p role="status">{notice}</p>}
      <form
        className="clients-filters"
        onSubmit={(e) => {
          e.preventDefault();
          setFilters({ ...draft });
          setPage(1);
        }}
      >
        <label>
          Buscar presupuesto o destinatario
          <input
            maxLength={100}
            value={draft.search}
            onChange={(e) =>
              setDraft((v) => ({ ...v, search: e.target.value }))
            }
          />
        </label>
        <label>
          Estado
          <select
            aria-label="Estado del presupuesto"
            value={draft.state}
            onChange={(e) => setDraft((v) => ({ ...v, state: e.target.value }))}
          >
            <option value="all">Todos</option>
            {Object.entries(QUOTE_STATES).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
        <label>
          Modalidad
          <select
            aria-label="Filtro de modalidad"
            value={draft.kind}
            onChange={(e) => setDraft((v) => ({ ...v, kind: e.target.value }))}
          >
            <option value="all">Todas</option>
            {Object.entries(QUOTE_KINDS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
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
        <div className="admin-actions">
          <button type="submit">Buscar presupuestos</button>
          <button
            type="button"
            onClick={() => {
              setDraft(EMPTY);
              setFilters({ ...EMPTY });
              setPage(1);
            }}
          >
            Limpiar filtros
          </button>
        </div>
      </form>
      {loading && <p role="status">Consultando presupuestos…</p>}
      {error && <p role="alert">{error}</p>}
      {!loading && !error && (
        <>
          <p>{rows.total} presupuestos encontrados</p>
          <div className="products-table-wrap">
            <table className="products-table">
              <thead>
                <tr>
                  {[
                    "Número",
                    "Cliente / destinatario",
                    "Fecha",
                    "Modalidad",
                    "Total",
                    "Estado",
                    "Acciones",
                  ].map((t) => (
                    <th key={t}>{t}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.items.map((r) => (
                  <tr key={r.id}>
                    <th scope="row">{r.number}</th>
                    <td>{r.recipientName}</td>
                    <td>{r.date}</td>
                    <td>{QUOTE_KINDS[r.kind]}</td>
                    <td>{price(r.total)}</td>
                    <td>
                      <strong>{QUOTE_STATES[r.state]}</strong>
                    </td>
                    <td>
                      <button
                        onClick={() => {
                          setQuote(null);
                          setSelected(r.id);
                        }}
                      >
                        <strong>Ver {r.number}</strong>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!rows.items.length && <p>No hay presupuestos para esta consulta.</p>}
          <div className="admin-pagination">
            <button disabled={page === 1} onClick={() => setPage((v) => v - 1)}>
              Presupuestos anteriores
            </button>
            <span>
              Página {page} de {Math.max(1, Math.ceil(rows.total / 10))}
            </span>
            <button
              disabled={page * 10 >= rows.total}
              onClick={() => setPage((v) => v + 1)}
            >
              Más presupuestos
            </button>
          </div>
        </>
      )}
      {selected !== null && (
        <Modal
          label="Detalle de presupuesto"
          wide
          onClose={() => {
            setSelected(null);
            setQuote(null);
          }}
        >
          <h2>{quote?.number ?? "Presupuesto"}</h2>
          {notice && <p role="status">{notice}</p>}
          {detailLoading && <p role="status">Consultando detalle…</p>}
          {detailError && <p role="alert">{detailError}</p>}
          {quote && !detailLoading && !detailError && (
            <>
              <p>
                <strong>{QUOTE_STATES[quote.state]}</strong> ·{" "}
                {QUOTE_KINDS[quote.kind]} · {quote.date} · Local {quote.local}
              </p>
              <p>
                <strong>{quote.recipientName}</strong>
                {quote.cuit ? ` · CUIT ${quote.cuit}` : ""}
                <br />
                {quote.address}
              </p>
              <p>
                Válido hasta:{" "}
                {quote.validUntil ?? "Sin vencimiento establecido"}
              </p>
              {quote.cancelReason && (
                <p>Motivo de anulación: {quote.cancelReason}</p>
              )}
              <div className="admin-actions">
                <button onClick={() => setPrinting(true)}>
                  Imprimir / Guardar PDF
                </button>
                {!quote.cancelled && (
                  <>
                    <button onClick={() => setEditor({ quote })}>
                      Editar presupuesto
                    </button>
                    <button onClick={() => setCancelling(true)}>
                      Anular presupuesto
                    </button>
                  </>
                )}
                <button onClick={() => setReload((v) => v + 1)}>
                  Actualizar detalle
                </button>
              </div>
              {lines()}
              <p className="sales-document-total">
                <strong>Total: {price(quote.total)}</strong>
              </p>
              <p>Bonificaciones: {price(quote.totalDiscount)}</p>
              <p>{quote.note}</p>
              <p className="field-hint">
                Precios y datos conservados de esta cotización. No constituye
                una venta ni reserva mercadería.
              </p>
            </>
          )}
        </Modal>
      )}
      {editor && (
        <QuoteForm
          request={request}
          quote={editor.quote}
          locals={locals}
          close={() => setEditor(null)}
          saved={(id) =>
            saved(id, "Presupuesto guardado sin modificar stock ni saldos.")
          }
        />
      )}
      {cancelling && quote && (
        <CancelQuote
          request={request}
          quote={quote}
          close={() => setCancelling(false)}
          saved={() =>
            saved(
              quote.id,
              "Presupuesto anulado. El documento y su historial se conservan.",
            )
          }
        />
      )}
      {printing && quote && (
        <Modal
          label="Documento de presupuesto"
          wide
          className="sales-print-root"
          onClose={() => setPrinting(false)}
        >
          <div className="sales-print-tools">
            <button onClick={() => window.print()}>
              Imprimir / Guardar PDF
            </button>
          </div>
          <article className="sales-print-sheet">
            <header>
              <img
                src="/logo-del-sol.png"
                alt="Distribuidora Del Sol"
                width="80"
                height="80"
              />
              <div>
                <h1>Presupuesto {quote.number}</h1>
                <p>Documento informativo sin valor fiscal</p>
              </div>
            </header>
            <p>
              <strong>{QUOTE_STATES[quote.state]}</strong> ·{" "}
              {QUOTE_KINDS[quote.kind]} · Fecha {quote.date} · Local{" "}
              {quote.local}
            </p>
            <p>
              <strong>{quote.recipientName}</strong>
              <br />
              {quote.cuit ? `CUIT ${quote.cuit}` : ""}
              <br />
              {quote.address}
            </p>
            <p>Vigencia: {quote.validUntil ?? "Sin vencimiento establecido"}</p>
            {quote.cancelReason && (
              <p>
                <strong>ANULADO: {quote.cancelReason}</strong>
              </p>
            )}
            <table>
              <thead>
                <tr>
                  <th>Producto</th>
                  <th>Cantidad</th>
                  <th>Precio unitario</th>
                  <th>Bonificación %</th>
                  <th>Importe</th>
                </tr>
              </thead>
              <tbody>
                {quote.items.map((r) => (
                  <tr key={r.id}>
                    <td>
                      {r.code} · {r.name}
                    </td>
                    <td>{r.quantity}</td>
                    <td>{price(r.unitPrice)}</td>
                    <td>{r.discount}</td>
                    <td>{price(r.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p>Bonificaciones: {price(quote.totalDiscount)}</p>
            <p className="sales-document-total">
              <strong>Total: {price(quote.total)}</strong>
            </p>
            <p>{quote.note}</p>
            <p>No genera una venta ni reserva mercadería.</p>
          </article>
        </Modal>
      )}
    </section>
  );
}
