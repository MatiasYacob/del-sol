import { Modal } from "../components/Modal";
import { CashDocumentButton } from "./CashDocument";
// #==========# CAJA POR LOCAL Y USUARIO; RESUMEN CONSERVADO AL CERRAR #==========#
import { useEffect, useState } from "react";
import { price, eventDate, useProductsApi } from "../products/api";
import type { Page, RequestApi } from "../products/api";
import { useSafeOperation, OperationFeedback } from "./commerce-ui";
import type { Till } from "./commerce-ui";
import {
  BusinessFilters,
  EMPTY_BUSINESS,
  queryString,
} from "./BusinessFilters";
import type { BusinessFilter } from "./BusinessFilters";
import { METHODS } from "../clients/api";
import "./sales.css";
type TillDetail = {
  id: number;
  local: number;
  userId: string;
  closedAt: string | null;
  fund: string;
  declared: string | null;
  difference: string | null;
  summary: {
    expectedCash: string;
    methods: { method: string; income: string; expense: string; net: string }[];
  };
  movements: Page<{
    id: number;
    type: string;
    method: string;
    amount: string;
    occurredAt: string;
    reason: string;
  }>;
};
export function CashPage({
  request,
  currentUserId,
}: {
  request: RequestApi;
  currentUserId: string;
}) {
  const [openingView, setOpeningView] = useState(false),
    [closingView, setClosingView] = useState(false),
    [detailError, setDetailError] = useState("");
  const [options, setOptions] = useState<number[]>([]),
    [local, setLocal] = useState(""),
    [fund, setFund] = useState("0,00"),
    [openNote, setOpenNote] = useState("");
  const [filters, setFilters] = useState<BusinessFilter>(EMPTY_BUSINESS),
    [page, setPage] = useState(1),
    [reload, setReload] = useState(0),
    [result, setResult] = useState<Page<Till>>({
      items: [],
      total: 0,
      page: 1,
      pageSize: 10,
    });
  const [selected, setSelected] = useState<number | null>(null),
    [lastClosed, setLastClosed] = useState<number | null>(null),
    [detail, setDetail] = useState<TillDetail | null>(null),
    [movementPage, setMovementPage] = useState(1),
    [declared, setDeclared] = useState(""),
    [closeNote, setCloseNote] = useState("");
  const [loading, setLoading] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [detailLoading, setDetailLoading] = useState(false);
  const opening = useSafeOperation(request),
    closing = useSafeOperation(request);
  useEffect(() => {
    const abort = new AbortController();
    request<{ locals: number[] }>("/productos/opciones", {
      signal: abort.signal,
    })
      .then((data) => {
        if (!abort.signal.aborted) {
          setOptions(data.locals);
          setLocal(String(data.locals[0] ?? ""));
        }
      })
      .catch((f) => {
        if (!abort.signal.aborted) setError(f.message);
      });
    return () => abort.abort();
  }, [request]);
  useEffect(() => {
    const abort = new AbortController();
    setLoading(true);
    setError("");
    request<Page<Till>>("/caja?" + queryString(filters, page), {
      signal: abort.signal,
    })
      .then((data) => {
        if (!abort.signal.aborted) setResult(data);
      })
      .catch((f) => {
        if (!abort.signal.aborted) setError(f.message);
      })
      .finally(() => {
        if (!abort.signal.aborted) setLoading(false);
      });
    return () => abort.abort();
  }, [request, filters, page, reload]);
  useEffect(() => {
    if (selected === null) return;
    const abort = new AbortController();
    setDetail(null);
    setDetailError("");
    setDetailLoading(true);
    request<TillDetail>(`/caja/${selected}?page=${movementPage}&pageSize=10`, {
      signal: abort.signal,
    })
      .then((data) => {
        if (!abort.signal.aborted) setDetail(data);
      })
      .catch((f) => {
        if (!abort.signal.aborted) setDetailError(f.message);
      })
      .finally(() => {
        if (!abort.signal.aborted) setDetailLoading(false);
      });
    return () => abort.abort();
  }, [request, selected, movementPage, reload]);
  return (
    <section className="administration clients" aria-label="Caja y cierres">
      <button
        className="admin-primary"
        type="button"
        onClick={() => setOpeningView(true)}
      >
        <strong>Abrir caja</strong>
      </button>
      <p>
        Cada caja pertenece a un usuario y un local. Los cierres conservan sus
        totales; las correcciones posteriores se registran en una caja abierta.
      </p>
      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert">{error}</p>}
      {openingView && (
        <Modal
          label="Abrir caja"
          onClose={() => setOpeningView(false)}
          busy={opening.busy}
        >
          <h2>Abrir caja</h2>
          <OperationFeedback operation={opening} />
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const result = await opening.run<{ id: number }>("/caja", {
                local: Number(local),
                fund: fund.replace(",", "."),
                note: openNote,
                requestId: crypto.randomUUID(),
              });
              if (result) {
                setNotice(`Caja ${result.id} abierta.`);
                setOpeningView(false);
                setClosingView(false);
                setSelected(result.id);
                setMovementPage(1);
                setReload((v) => v + 1);
              }
            }}
          >
            <fieldset className="admin-fieldset" disabled={opening.frozen}>
              <div className="admin-form-grid">
                <label>
                  Local de apertura
                  <select
                    aria-label="Local de apertura"
                    value={local}
                    onChange={(e) => setLocal(e.target.value)}
                  >
                    {options.map((value) => (
                      <option key={value} value={value}>
                        Local {value}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Fondo inicial
                  <input
                    required
                    inputMode="decimal"
                    pattern="[0-9]{1,20}([.,][0-9]{1,2})?"
                    value={fund}
                    onChange={(e) => setFund(e.target.value)}
                  />
                </label>
                <label>
                  Observación de apertura
                  <input
                    maxLength={200}
                    value={openNote}
                    onChange={(e) => setOpenNote(e.target.value)}
                  />
                </label>
              </div>
            </fieldset>
            <button
              className="admin-primary"
              disabled={opening.busy || !local}
              type="submit"
            >
              <strong>
                {opening.pending ? "Reintentar apertura" : "Abrir caja"}
              </strong>
            </button>
          </form>
        </Modal>
      )}
      <h2>Cajas y cierres</h2>
      <p className="field-hint">
        Las fechas del filtro corresponden a la apertura del turno.
      </p>
      <BusinessFilters
        request={request}
        cash
        onApply={(value) => {
          setFilters(value);
          setPage(1);
          setReload((v) => v + 1);
        }}
      />
      <button onClick={() => setReload((v) => v + 1)}>
        Actualizar cajas y movimientos
      </button>
      {loading && <p role="status">Consultando cajas…</p>}
      {!loading && (
        <>
          <p>{result.total} cajas encontradas</p>
          <div className="products-table-wrap">
            <table className="products-table">
              <thead>
                <tr>
                  {[
                    "Caja",
                    "Local",
                    "Usuario",
                    "Apertura",
                    "Estado",
                    "Diferencia",
                    "Acciones",
                  ].map((label) => (
                    <th key={label}>{label}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {result.items.map((row) => (
                  <tr key={row.id}>
                    <th scope="row">{row.id}</th>
                    <td>{row.local}</td>
                    <td>{row.username}</td>
                    <td>{eventDate(row.openedAt)}</td>
                    <td>{row.closedAt ? "Cerrada" : "Abierta"}</td>
                    <td>
                      {row.difference === null ? "—" : price(row.difference)}
                    </td>
                    <td>
                      <button
                        disabled={closing.frozen}
                        onClick={() => {
                          setLastClosed(null);
                          setClosingView(false);
                          setSelected(row.id);
                          setMovementPage(1);
                          setDeclared("");
                          setCloseNote("");
                        }}
                      >
                        <strong>Ver caja {row.id}</strong>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="admin-pagination">
            <button disabled={page === 1} onClick={() => setPage((v) => v - 1)}>
              Anteriores
            </button>
            <span>
              Página {page} de {Math.max(1, Math.ceil(result.total / 10))}
            </span>
            <button
              disabled={page * 10 >= result.total}
              onClick={() => setPage((v) => v + 1)}
            >
              Siguientes
            </button>
          </div>
        </>
      )}
      {selected !== null && (
        <Modal
          label={
            closingView
              ? `Cerrar caja ${selected}`
              : `Detalle de caja ${selected}`
          }
          wide={!closingView}
          busy={closing.busy}
          onClose={() => {
            setSelected(null);
            setDetail(null);
            setClosingView(false);
          }}
        >
          {notice && <p role="status">{notice}</p>}
          {detailLoading && <p role="status">Consultando detalle de caja…</p>}
          {detailError && <p role="alert">{detailError}</p>}
          {detail && (
            <section className="admin-editor" aria-label="Detalle de caja">
              {closingView &&
              !detail.closedAt &&
              detail.userId === currentUserId ? (
                <>
                  <h3>Cerrar caja</h3>
                  <OperationFeedback operation={closing} />
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      const result = await closing.run(
                        `/caja/${detail.id}/cerrar`,
                        {
                          declared: declared.replace(",", "."),
                          note: closeNote,
                          requestId: crypto.randomUUID(),
                        },
                      );
                      if (result) {
                        setLastClosed(detail.id);
                        setNotice(
                          `Caja ${detail.id} cerrada. El resumen quedó conservado.`,
                        );
                        setClosingView(false);
                        setReload((v) => v + 1);
                      }
                    }}
                  >
                    <fieldset
                      className="admin-fieldset"
                      disabled={closing.frozen}
                    >
                      <label>
                        Efectivo contado
                        <input
                          required
                          inputMode="decimal"
                          pattern="[0-9]{1,20}([.,][0-9]{1,2})?"
                          value={declared}
                          onChange={(e) => setDeclared(e.target.value)}
                        />
                      </label>
                      <label>
                        Observación del cierre
                        <input
                          maxLength={200}
                          value={closeNote}
                          onChange={(e) => setCloseNote(e.target.value)}
                        />
                      </label>
                    </fieldset>
                    <button
                      className="admin-primary"
                      type="submit"
                      disabled={closing.busy}
                    >
                      <strong>
                        {closing.pending
                          ? "Reintentar cierre"
                          : "Confirmar cierre de caja"}
                      </strong>
                    </button>
                  </form>

                  <button
                    type="button"
                    disabled={closing.busy}
                    onClick={() => setClosingView(false)}
                  >
                    Volver al detalle
                  </button>
                </>
              ) : (
                <>
                  <h2>
                    Caja {detail.id} · Local {detail.local}
                  </h2>
                  <CashDocumentButton
                    request={request}
                    id={detail.id}
                    closed={Boolean(detail.closedAt)}
                    justClosed={lastClosed === detail.id}
                  />
                  <dl className="sales-summary">
                    <div>
                      <dt>Fondo inicial</dt>
                      <dd>{price(detail.fund)}</dd>
                    </div>
                    <div>
                      <dt>Efectivo esperado</dt>
                      <dd>{price(detail.summary.expectedCash)}</dd>
                    </div>
                    {detail.closedAt && (
                      <>
                        <div>
                          <dt>Efectivo declarado</dt>
                          <dd>{price(detail.declared)}</dd>
                        </div>
                        <div>
                          <dt>Diferencia</dt>
                          <dd>{price(detail.difference)}</dd>
                        </div>
                      </>
                    )}
                  </dl>
                  <div className="products-table-wrap">
                    <table className="products-table">
                      <thead>
                        <tr>
                          <th>Medio</th>
                          <th>Ingresos</th>
                          <th>Egresos</th>
                          <th>Neto</th>
                        </tr>
                      </thead>
                      <tbody>
                        {detail.summary.methods.map((row) => (
                          <tr key={row.method}>
                            <th scope="row">
                              {METHODS[row.method] ?? row.method}
                            </th>
                            <td>{price(row.income)}</td>
                            <td>{price(row.expense)}</td>
                            <td>{price(row.net)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {!detail.closedAt && detail.userId === currentUserId && (
                    <button
                      type="button"
                      className="admin-primary"
                      onClick={() => setClosingView(true)}
                    >
                      <strong>Cerrar caja</strong>
                    </button>
                  )}
                  <h3>Movimientos</h3>
                  <div className="products-table-wrap">
                    <table className="products-table">
                      <thead>
                        <tr>
                          {["Fecha", "Tipo", "Medio", "Importe", "Motivo"].map(
                            (label) => (
                              <th key={label}>{label}</th>
                            ),
                          )}
                        </tr>
                      </thead>
                      <tbody>
                        {detail.movements.items.map((row) => (
                          <tr key={row.id}>
                            <td>{eventDate(row.occurredAt)}</td>
                            <td>{row.type}</td>
                            <td>{METHODS[row.method]}</td>
                            <td>{price(row.amount)}</td>
                            <td>{row.reason}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div className="admin-pagination">
                    <button
                      disabled={movementPage === 1}
                      onClick={() => setMovementPage((v) => v - 1)}
                    >
                      Movimientos anteriores
                    </button>
                    <span>
                      Página {movementPage} de{" "}
                      {Math.max(1, Math.ceil(detail.movements.total / 10))}
                    </span>
                    <button
                      disabled={movementPage * 10 >= detail.movements.total}
                      onClick={() => setMovementPage((v) => v + 1)}
                    >
                      Más movimientos
                    </button>
                  </div>
                </>
              )}
            </section>
          )}
        </Modal>
      )}
    </section>
  );
}
export function CashModulePage({
  csrfToken,
  onUnauthorized,
  currentUserId,
}: {
  csrfToken: string;
  onUnauthorized: () => void;
  currentUserId: string;
}) {
  const request = useProductsApi(csrfToken, onUnauthorized);
  return <CashPage request={request} currentUserId={currentUserId} />;
}
