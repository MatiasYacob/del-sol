import { Modal } from "../components/Modal";
// #==========# CONSULTA, SALDO INICIAL ÚNICO Y PAGOS #==========#
import { useEffect, useRef, useState } from "react";
import type {
  Account,
  Client,
  FinancialMovement,
  Page,
  RequestApi,
} from "./api";
import { eventDate, METHODS, money } from "./api";
import { MovementCorrectionForm } from "./MovementCorrectionForm";
import { FinancialForm } from "./ClientForms";
const EMPTY = { search: "", from: "", to: "", action: "" };
export function ClientAccount({
  id,
  request,
  canOpen,
  reload,
  onChange,
  onBusyChange,
  close,
}: {
  id: number;
  request: RequestApi;
  canOpen: boolean;
  reload: number;
  onChange: () => void;
  onBusyChange: (busy: boolean) => void;
  close: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
  }, []);
  const [client, setClient] = useState<Client | null>(null),
    [account, setAccount] = useState<Account | null>(null);
  const [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false),
    [form, setForm] = useState<"opening" | "payment" | null>(null);
  const [draft, setDraft] = useState(EMPTY),
    [filters, setFilters] = useState(EMPTY),
    [page, setPage] = useState(1);
  const [history, setHistory] = useState<Page<FinancialMovement>>({
    items: [],
    total: 0,
    page: 1,
    pageSize: 10,
  });
  const [historyLoading, setHistoryLoading] = useState(true),
    [historyError, setHistoryError] = useState("");
  const [retry, setRetry] = useState(0);
  const [correction, setCorrection] = useState<{
    movement: FinancialMovement;
    cancelling: boolean;
  } | null>(null);
  useEffect(() => {
    const abort = new AbortController();
    setLoading(true);
    setError("");
    Promise.all([
      request<Client>(`/clientes/${id}`, { signal: abort.signal }),
      request<Account>(`/clientes/${id}/cuenta`, { signal: abort.signal }),
    ])
      .then(([c, a]) => {
        if (!abort.signal.aborted) {
          setClient(c);
          setAccount(a);
        }
      })
      .catch((failure) => {
        if (!abort.signal.aborted) setError(failure.message);
      })
      .finally(() => {
        if (!abort.signal.aborted) setLoading(false);
      });
    return () => abort.abort();
  }, [id, request, reload, retry]);
  useEffect(() => {
    const abort = new AbortController();
    setHistoryLoading(true);
    setHistoryError("");
    request<Page<FinancialMovement>>(
      `/clientes/${id}/movimientos?` +
        new URLSearchParams({ ...filters, page: String(page) }),
      { signal: abort.signal },
    )
      .then((data) => {
        if (!abort.signal.aborted) setHistory(data);
      })
      .catch((failure) => {
        if (!abort.signal.aborted) setHistoryError(failure.message);
      })
      .finally(() => {
        if (!abort.signal.aborted) setHistoryLoading(false);
      });
    return () => abort.abort();
  }, [id, request, filters, page, reload, retry]);
  async function save(body: unknown) {
    setBusy(true);
    onBusyChange(true);
    setError("");
    setNotice("");
    try {
      await request(
        `/clientes/${id}/${form === "payment" ? "pagos" : "saldo-inicial"}`,
        { method: "POST", body: JSON.stringify(body) },
      );
      setNotice(
        form === "payment"
          ? "Pago registrado y aplicado a la deuda más antigua. Saldo actualizado."
          : "Saldo inicial registrado.",
      );
      setForm(null);
      setPage(1);
      onChange();
    } catch (failure) {
      setError((failure as Error).message);
      throw failure;
    } finally {
      setBusy(false);
      onBusyChange(false);
    }
  }
  async function correct(body: unknown) {
    if (!correction) return;
    setBusy(true);
    onBusyChange(true);
    setError("");
    setNotice("");
    try {
      await request(
        `/clientes/${id}/movimientos/${correction.movement.id}/correcciones`,
        { method: "POST", body: JSON.stringify(body) },
      );
      setNotice(
        correction.cancelling
          ? "Movimiento anulado. Saldo y stock actualizados."
          : "Movimiento corregido. Saldo y vencimientos actualizados.",
      );
      setCorrection(null);
      setPage(1);
      onChange();
    } catch (failure) {
      setError((failure as Error).message);
      throw failure;
    } finally {
      setBusy(false);
      onBusyChange(false);
    }
  }
  return (
    <section
      className="admin-editor client-account"
      aria-label="Cuenta corriente del cliente"
    >
      <div className="admin-list-heading">
        <h2 tabIndex={-1} ref={heading}>
          Cuenta corriente{client ? ` · ${client.name}` : ""}
        </h2>
        <div className="admin-actions">
          <button
            disabled={busy || loading}
            onClick={() => setRetry((v) => v + 1)}
          >
            Actualizar cuenta
          </button>
          <button disabled={busy} onClick={close}>
            Cerrar cuenta
          </button>
        </div>
      </div>
      {loading && <p role="status">Consultando cuenta…</p>}
      {error && !form && !correction && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {client && account && (
        <>
          <dl className="client-account-summary">
            <div>
              <dt>Cliente</dt>
              <dd>{client.name}</dd>
            </div>
            <div>
              <dt>CUIT</dt>
              <dd>{client.cuit ?? "Sin dato"}</dd>
            </div>
            <div>
              <dt>Zona</dt>
              <dd>{client.zone}</dd>
            </div>
            <div>
              <dt>Saldo adeudado</dt>
              <dd className="client-balance">{money(account.balance)}</dd>
            </div>
          </dl>
          <div className="admin-actions">
            {canOpen && account.initialBalanceAvailable && (
              <button
                disabled={busy || loading}
                onClick={() => {
                  setCorrection(null);
                  setForm("opening");
                  setError("");
                }}
              >
                Cargar saldo inicial
              </button>
            )}
            <button
              className="admin-primary"
              disabled={
                busy || loading || !client.active || account.balance === "0.00"
              }
              onClick={() => {
                setCorrection(null);
                setForm("payment");
                setError("");
              }}
            >
              Registrar pago
            </button>
          </div>
          {account.balance === "0.00" && !form && (
            <p className="field-hint">
              La cuenta está al día. Los pagos se habilitan cuando existe deuda.
              Las ventas mayoristas se registran desde Ventas.
            </p>
          )}
          {form && (
            <Modal
              label={
                form === "payment" ? "Registrar pago" : "Cargar saldo inicial"
              }
              busy={busy}
              onClose={() => {
                setForm(null);
                setError("");
              }}
            >
              {error && <p role="alert">{error}</p>}
              <section
                className="client-financial-form"
                aria-label={
                  form === "payment"
                    ? "Registrar pago"
                    : "Carga de saldo inicial"
                }
              >
                <h3>
                  {form === "payment"
                    ? "Registrar pago"
                    : "Carga única de saldo inicial"}
                </h3>
                <FinancialForm
                  request={request}
                  key={form}
                  payment={form === "payment"}
                  balance={account.balance}
                  busy={busy || loading}
                  save={save}
                  cancel={() => {
                    setForm(null);
                    setError("");
                  }}
                />
              </section>
            </Modal>
          )}
        </>
      )}
      {correction && (
        <Modal
          label={
            correction.cancelling ? "Anular movimiento" : "Modificar movimiento"
          }
          busy={busy}
          onClose={() => {
            setCorrection(null);
            setError("");
          }}
        >
          {error && <p role="alert">{error}</p>}
          <MovementCorrectionForm
            request={request}
            key={`${correction.movement.id}-${correction.cancelling}`}
            movement={correction.movement}
            cancelling={correction.cancelling}
            busy={busy || loading}
            save={correct}
            close={() => {
              setCorrection(null);
              setError("");
            }}
          />
        </Modal>
      )}
      <h3>Historial financiero</h3>
      <p className="field-hint">
        Solo operaciones de esta cuenta. Los saldos anterior y posterior
        corresponden al registro original; las correcciones aparecen como
        eventos nuevos. Fechas y horas de Argentina (UTC−03:00).
      </p>
      <form
        className="clients-filters"
        onSubmit={(event) => {
          event.preventDefault();
          setFilters({ ...draft });
          setPage(1);
        }}
      >
        <label>
          Buscar en historial
          <input
            value={draft.search}
            maxLength={100}
            onChange={(e) =>
              setDraft((v) => ({ ...v, search: e.target.value }))
            }
          />
        </label>
        <label>
          Actividad de cuenta
          <select
            aria-label="Actividad de cuenta"
            value={draft.action}
            onChange={(e) =>
              setDraft((v) => ({ ...v, action: e.target.value }))
            }
          >
            <option value="">Todas</option>
            <option value="saldo_inicial">Saldo inicial</option>
            <option value="pagar">Pagos</option>
            <option value="crear">Venta mayorista</option>
            <option value="editar">Correcciones</option>
            <option value="anular">Anulaciones</option>
            <option value="devolucion">Devoluciones</option>
          </select>
        </label>
        <label>
          Desde
          <input
            type="date"
            min="2000-01-01"
            max="2100-12-31"
            value={draft.from}
            onChange={(e) => setDraft((v) => ({ ...v, from: e.target.value }))}
          />
        </label>
        <label>
          Hasta
          <input
            type="date"
            min={draft.from || "2000-01-01"}
            max="2100-12-31"
            value={draft.to}
            onChange={(e) => setDraft((v) => ({ ...v, to: e.target.value }))}
          />
        </label>
        <div className="admin-actions">
          <button type="submit" disabled={busy}>
            Buscar movimientos
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setDraft(EMPTY);
              setFilters({ ...EMPTY });
              setPage(1);
            }}
          >
            Limpiar historial
          </button>
        </div>
      </form>
      {historyLoading && <p role="status">Cargando movimientos…</p>}
      {historyError && (
        <p role="alert">
          {historyError}{" "}
          <button onClick={() => setRetry((v) => v + 1)}>
            Reintentar historial
          </button>
        </p>
      )}
      {!historyLoading && !historyError && (
        <>
          <p role="status">{history.total} movimientos encontrados</p>
          {history.items.length ? (
            <div
              className="products-table-wrap"
              tabIndex={0}
              aria-label="Historial financiero con desplazamiento horizontal"
            >
              <table className="products-table">
                <thead>
                  <tr>
                    {[
                      "Fecha",
                      "Usuario",
                      "Actividad",
                      "Importe",
                      "Saldo anterior",
                      "Saldo posterior",
                      "Medio",
                      "Referencia / motivo",
                      "Estado / acciones",
                    ].map((label) => (
                      <th key={label} scope="col">
                        {label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {history.items.map((row) => (
                    <tr key={row.id}>
                      <td>{eventDate(row.occurredAt)}</td>
                      <td>{row.actorName}</td>
                      <td>
                        {row.action === "pagar"
                          ? "Pago"
                          : row.action === "crear"
                            ? "Venta mayorista"
                            : row.action === "anular"
                              ? "Anulación"
                              : row.action === "editar"
                                ? "Corrección"
                                : row.action === "devolucion"
                                  ? "Devolución"
                                  : "Saldo inicial"}
                      </td>
                      <td className="product-price">
                        {money(row.cancelled ? "0.00" : row.current.amount)}
                      </td>
                      <td className="product-price">
                        {money(row.detail.before?.balance ?? "0.00")}
                      </td>
                      <td className="product-price">
                        {money(row.detail.after.balance)}
                      </td>
                      <td>{METHODS[row.current.method ?? ""] ?? "—"}</td>
                      <td>
                        {[
                          row.current.reference,
                          row.current.note,
                          row.current.reason,
                        ]
                          .filter(Boolean)
                          .join(" · ") || "—"}
                      </td>
                      <td>
                        {row.cancelled ? (
                          <strong>Anulado</strong>
                        ) : row.version > 0 ? (
                          <strong>Corregido · versión {row.version}</strong>
                        ) : null}
                        {canOpen && row.correctable && !row.cancelled && (
                          <div className="admin-row-actions">
                            <button
                              disabled={busy || loading}
                              aria-label={`Modificar movimiento ${row.id}`}
                              onClick={() => {
                                setCorrection({
                                  movement: row,
                                  cancelling: false,
                                });
                                setForm(null);
                                setError("");
                                setNotice("");
                              }}
                            >
                              <strong>Modificar</strong>
                            </button>
                            <button
                              disabled={busy || loading}
                              aria-label={`Anular movimiento ${row.id}`}
                              onClick={() => {
                                setCorrection({
                                  movement: row,
                                  cancelling: true,
                                });
                                setForm(null);
                                setError("");
                                setNotice("");
                              }}
                            >
                              <strong>Anular</strong>
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p>No hay movimientos para esta consulta.</p>
          )}
          <div className="admin-pagination client-form-actions">
            <button
              disabled={busy || page <= 1}
              onClick={() => setPage((v) => v - 1)}
            >
              Movimientos anteriores
            </button>
            <span>
              Página {page} de {Math.max(1, Math.ceil(history.total / 10))}
            </span>
            <button
              disabled={busy || page * 10 >= history.total}
              onClick={() => setPage((v) => v + 1)}
            >
              Más movimientos
            </button>
          </div>
        </>
      )}
    </section>
  );
}
