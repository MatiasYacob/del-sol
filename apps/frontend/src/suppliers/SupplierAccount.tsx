import { Modal } from "../components/Modal";
// #==========# CUENTA DEL PROVEEDOR: DEUDA, CRÉDITO Y APLICACIONES REALES #==========#
import { useEffect, useRef, useState } from "react";
import type { Page, RequestApi } from "../products/api";
import { price } from "../products/api";
import { SupplierFinancialForm } from "./SupplierFinancialForm";
import { SUPPLIER_KINDS, paymentName, supplierDate } from "./api";
import type {
  Supplier,
  SupplierKind,
  SupplierMovement,
  SupplierApplication,
} from "./api";
export function SupplierAccount({
  request,
  id,
  onBack,
  onChanged,
}: {
  request: RequestApi;
  id: number;
  onBack: () => void;
  onChanged: () => void;
}) {
  const [supplier, setSupplier] = useState<Supplier | null>(null),
    [rows, setRows] = useState<Page<SupplierMovement>>({
      items: [],
      total: 0,
      page: 1,
      pageSize: 10,
    }),
    [page, setPage] = useState(1),
    [reload, setReload] = useState(0),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [form, setForm] = useState<SupplierKind | null>(null),
    [draft, setDraft] = useState({ search: "", kind: "all", from: "", to: "" }),
    [filters, setFilters] = useState(draft),
    [selected, setSelected] = useState<SupplierMovement | null>(null),
    [applications, setApplications] = useState<SupplierApplication[]>([]),
    [detailLoading, setDetailLoading] = useState(false),
    [detailError, setDetailError] = useState("");
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    title.current?.focus();
  }, []);
  useEffect(() => {
    const abort = new AbortController();
    setLoading(true);
    setError("");
    const query = new URLSearchParams({
      ...filters,
      page: String(page),
      pageSize: "10",
    });
    Promise.all([
      request<Supplier>(`/proveedores/${id}`, { signal: abort.signal }),
      request<Page<SupplierMovement>>(
        `/proveedores/${id}/movimientos?${query}`,
        { signal: abort.signal },
      ),
    ])
      .then(([account, history]) => {
        if (!abort.signal.aborted) {
          setSupplier(account);
          setRows(history);
        }
      })
      .catch((f) => {
        if (!abort.signal.aborted) setError(f.message);
      })
      .finally(() => {
        if (!abort.signal.aborted) setLoading(false);
      });
    return () => abort.abort();
  }, [request, id, page, reload, filters]);
  useEffect(() => {
    if (!selected) return;
    const abort = new AbortController();
    setDetailLoading(true);
    setDetailError("");
    setApplications([]);
    request<SupplierApplication[]>(
      `/proveedores/${id}/movimientos/${selected.kind}/${selected.id}/aplicaciones`,
      { signal: abort.signal },
    )
      .then((data) => {
        if (!abort.signal.aborted) setApplications(data);
      })
      .catch((f) => {
        if (!abort.signal.aborted) setDetailError(f.message);
      })
      .finally(() => {
        if (!abort.signal.aborted) setDetailLoading(false);
      });
    return () => abort.abort();
  }, [request, id, selected, reload]);
  return (
    <section className="administration suppliers-account">
      <button type="button" onClick={onBack}>
        <strong>Volver a proveedores</strong>
      </button>
      <h2 ref={title} tabIndex={-1}>
        Cuenta corriente · {supplier?.name ?? "Proveedor"}
      </h2>
      {error && <p role="alert">{error}</p>}
      {loading && <p role="status">Consultando cuenta del proveedor…</p>}
      {supplier && (
        <>
          <dl className="sales-summary">
            <div>
              <dt>Deuda pendiente</dt>
              <dd>{price(supplier.debt)}</dd>
            </div>
            <div>
              <dt>Saldo a favor de la distribuidora</dt>
              <dd>{price(supplier.credit)}</dd>
            </div>
            <div>
              <dt>Deuda vencida</dt>
              <dd
                className={
                  supplier.overdueBalance !== "0.00" ? "supplier-overdue" : ""
                }
              >
                {price(supplier.overdueBalance)}
              </dd>
            </div>
          </dl>
          {!supplier.active && (
            <p>
              Proveedor dado de baja. El historial se conserva; reactivarlo
              permite registrar nuevos movimientos.
            </p>
          )}
          <div className="admin-actions">
            {(["invoice", "payment", "credit"] as const).map((kind) => (
              <button
                type="button"
                key={kind}
                disabled={!supplier.active || loading}
                aria-pressed={form === kind}
                onClick={() => setForm(kind)}
              >
                <strong>
                  {kind === "invoice"
                    ? "Registrar factura"
                    : kind === "payment"
                      ? "Registrar pago"
                      : "Registrar nota de crédito"}
                </strong>
              </button>
            ))}
          </div>
          {form && (
            <SupplierFinancialForm
              key={form}
              request={request}
              supplier={supplier}
              kind={form}
              onClose={() => setForm(null)}
              onSaved={() => {
                setPage(1);
                setReload((v) => v + 1);
                onChanged();
              }}
            />
          )}
        </>
      )}
      <h3>Movimientos de cuenta</h3>
      <form
        className="clients-filters"
        onSubmit={(e) => {
          e.preventDefault();
          setFilters({ ...draft });
          setPage(1);
          setReload((v) => v + 1);
        }}
      >
        <label>
          Buscar comprobante
          <input
            value={draft.search}
            maxLength={100}
            onChange={(e) =>
              setDraft((v) => ({ ...v, search: e.target.value }))
            }
          />
        </label>
        <label>
          Tipo de movimiento
          <select
            aria-label="Tipo de movimiento"
            value={draft.kind}
            onChange={(e) => setDraft((v) => ({ ...v, kind: e.target.value }))}
          >
            <option value="all">Todos</option>
            {Object.entries(SUPPLIER_KINDS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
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
        <button type="submit">
          <strong>Filtrar movimientos</strong>
        </button>
      </form>
      {!loading && !error && (
        <>
          <p>{rows.total} movimientos encontrados</p>
          <div className="products-table-wrap">
            <table className="products-table">
              <thead>
                <tr>
                  {[
                    "Tipo",
                    "Número",
                    "Fecha",
                    "Importe",
                    "Vencimiento",
                    "Pendiente / disponible",
                    "Acciones",
                  ].map((label) => (
                    <th key={label}>{label}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.items.map((row) => (
                  <tr key={row.kind + row.id}>
                    <td>{SUPPLIER_KINDS[row.kind]}</td>
                    <th scope="row">{row.number}</th>
                    <td>{supplierDate(row.date)}</td>
                    <td>{price(row.amount)}</td>
                    <td>{supplierDate(row.dueDate)}</td>
                    <td>
                      {row.kind === "invoice" ? (
                        <>Pendiente: {price(row.pending)}</>
                      ) : row.kind === "credit" ? (
                        <>Disponible: {price(row.pending)}</>
                      ) : (
                        paymentName(row.method)
                      )}
                    </td>
                    <td>
                      <button type="button" onClick={() => setSelected(row)}>
                        <strong>Ver aplicaciones {row.number}</strong>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {rows.items.length === 0 && (
            <p>No hay movimientos para los filtros elegidos.</p>
          )}
          <div className="admin-pagination">
            <button
              type="button"
              disabled={page === 1}
              onClick={() => setPage((v) => v - 1)}
            >
              Movimientos anteriores
            </button>
            <span>
              Página {page} de {Math.max(1, Math.ceil(rows.total / 10))}
            </span>
            <button
              type="button"
              disabled={page * 10 >= rows.total}
              onClick={() => setPage((v) => v + 1)}
            >
              Más movimientos
            </button>
          </div>
        </>
      )}
      {selected && (
        <Modal
          label="Aplicaciones del comprobante"
          wide
          onClose={() => setSelected(null)}
        >
          <section
            className="suppliers-panel"
            aria-label="Aplicaciones del comprobante"
          >
            <h3>
              {SUPPLIER_KINDS[selected.kind]} {selected.number}
            </h3>
            <p>
              Fecha: {supplierDate(selected.date)} · Importe:{" "}
              {price(selected.amount)}
            </p>
            {selected.reason && <p>Motivo: {selected.reason}</p>}
            {selected.invoiceId && (
              <p>ID de factura de origen: {selected.invoiceId}</p>
            )}
            {detailLoading && <p role="status">Consultando aplicaciones…</p>}
            {detailError && <p role="alert">{detailError}</p>}
            {!detailLoading &&
              !detailError &&
              (applications.length ? (
                <div className="products-table-wrap">
                  <table className="products-table">
                    <thead>
                      <tr>
                        <th>Factura cancelada</th>
                        <th>Origen</th>
                        <th>Importe aplicado</th>
                      </tr>
                    </thead>
                    <tbody>
                      {applications.map((row) => (
                        <tr key={row.id}>
                          <th scope="row">{row.invoiceNumber}</th>
                          <td>
                            {row.paymentId
                              ? `Pago ID ${row.paymentId}`
                              : `Nota de crédito ID ${row.creditId}`}
                          </td>
                          <td>{price(row.amount)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p>
                  Este comprobante no tiene aplicaciones. Una nota disponible se
                  utilizará al registrar próximas facturas.
                </p>
              ))}
            <button type="button" onClick={() => setSelected(null)}>
              Cerrar aplicaciones
            </button>
          </section>
        </Modal>
      )}
    </section>
  );
}
