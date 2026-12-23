import { Modal } from "../components/Modal";
// #==========# FACTURAS, PAGOS FIFO Y NOTAS RECIBIDAS SIN DUPLICAR REINTENTOS #==========#
import { useEffect, useRef, useState } from "react";
import type { Page, RequestApi } from "../products/api";
import { price } from "../products/api";
import { OperationFeedback, useSafeOperation } from "../sales/commerce-ui";
import { SUPPLIER_KINDS, SUPPLIER_PAYMENTS, supplierToday } from "./api";
import type { Supplier, SupplierKind, SupplierMovement } from "./api";
export function SupplierFinancialForm({
  request,
  supplier,
  kind,
  onSaved,
  onClose,
}: {
  request: RequestApi;
  supplier: Supplier;
  kind: SupplierKind;
  onSaved: () => void;
  onClose: () => void;
}) {
  const [number, setNumber] = useState(""),
    [amount, setAmount] = useState(""),
    [date, setDate] = useState(supplierToday),
    [dueDate, setDueDate] = useState(supplierToday),
    [method, setMethod] = useState("efectivo"),
    [reason, setReason] = useState(""),
    [invoiceId, setInvoiceId] = useState(""),
    [selectedInvoice, setSelectedInvoice] = useState<SupplierMovement | null>(
      null,
    ),
    [search, setSearch] = useState(""),
    [page, setPage] = useState(1),
    [invoiceRows, setInvoiceRows] = useState<Page<SupplierMovement>>({
      items: [],
      total: 0,
      page: 1,
      pageSize: 10,
    }),
    [invoiceError, setInvoiceError] = useState(""),
    [invoiceLoading, setInvoiceLoading] = useState(false),
    [notice, setNotice] = useState("");
  const operation = useSafeOperation(request),
    feedback = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (kind !== "credit") return;
    const abort = new AbortController();
    setInvoiceError("");
    setInvoiceLoading(true);
    request<Page<SupplierMovement>>(
      `/proveedores/${supplier.id}/movimientos?kind=invoice&page=${page}&pageSize=10&search=${encodeURIComponent(search)}`,
      { signal: abort.signal },
    )
      .then((value) => {
        if (!abort.signal.aborted) setInvoiceRows(value);
      })
      .catch((f) => {
        if (!abort.signal.aborted) setInvoiceError(f.message);
      })
      .finally(() => {
        if (!abort.signal.aborted) setInvoiceLoading(false);
      });
    return () => abort.abort();
  }, [request, supplier.id, kind, search, page]);
  useEffect(() => {
    if (notice || operation.error) {
      feedback.current?.focus({ preventScroll: true });
      feedback.current?.scrollIntoView({
        block: "nearest",
        behavior: "instant",
      });
    }
  }, [notice, operation.error]);
  async function confirm(e: React.FormEvent) {
    e.preventDefault();
    setNotice("");
    const payload = {
      amount: amount.trim().replace(",", "."),
      date,
      requestId: crypto.randomUUID(),
      ...(kind === "invoice"
        ? { number, dueDate }
        : kind === "payment"
          ? { receipt: Number(number), method }
          : {
              number,
              invoiceId: invoiceId ? Number(invoiceId) : null,
              reason,
            }),
    };
    const endpoint =
      kind === "invoice"
        ? "facturas"
        : kind === "payment"
          ? "pagos"
          : "notas-credito";
    const result = await operation.run<{ id: number; balance: string }>(
      `/proveedores/${supplier.id}/${endpoint}`,
      payload,
    );
    if (result) {
      setNotice(
        `${SUPPLIER_KINDS[kind]} ${kind === "payment" ? "registrado" : "registrada"}. Saldo de cuenta: ${price(result.balance)}.`,
      );
      setNumber("");
      setAmount("");
      setReason("");
      setInvoiceId("");
      setSelectedInvoice(null);
      onSaved();
    }
  }
  return (
    <Modal
      label={`Registrar ${SUPPLIER_KINDS[kind].toLowerCase()}`}
      busy={operation.busy}
      onClose={onClose}
    >
      <section
        className="suppliers-panel"
        aria-label={`Registrar ${SUPPLIER_KINDS[kind].toLowerCase()}`}
      >
        <h3>
          {kind === "invoice"
            ? "Registrar factura recibida"
            : kind === "payment"
              ? "Registrar pago a proveedor"
              : "Registrar nota de crédito recibida"}
        </h3>
        <p>
          {kind === "invoice"
            ? "Aumenta la deuda y aplica el saldo a favor disponible. No ingresa mercadería."
            : kind === "payment"
              ? "El pago cancela primero las facturas más antiguas por fecha de emisión. Registra un pago ya efectuado; no genera un egreso automático de Caja."
              : "Reduce la deuda y conserva el excedente a favor. Si elegís una factura de origen, se aplica primero a ella. No mueve mercadería ni registra un reintegro de dinero."}
        </p>
        <form onSubmit={(e) => void confirm(e)}>
          <fieldset className="admin-fieldset" disabled={operation.frozen}>
            <div className="admin-form-grid">
              <label>
                {kind === "payment"
                  ? "Número de recibo"
                  : kind === "invoice"
                    ? "Número de factura"
                    : "Número de nota de crédito"}
                <input
                  required
                  maxLength={kind === "payment" ? 10 : 13}
                  type={kind === "payment" ? "number" : "text"}
                  min={kind === "payment" ? 1 : undefined}
                  max={kind === "payment" ? 2147483647 : undefined}
                  step={kind === "payment" ? 1 : undefined}
                  value={number}
                  onChange={(e) => setNumber(e.target.value)}
                />
              </label>
              <label>
                Importe
                <input
                  required
                  inputMode="decimal"
                  maxLength={23}
                  value={amount}
                  placeholder="1000,00"
                  onChange={(e) => setAmount(e.target.value)}
                />
              </label>
              <label>
                Fecha de emisión o pago
                <input
                  required
                  type="date"
                  max={supplierToday()}
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                />
              </label>
              {kind === "invoice" && (
                <label>
                  Vencimiento de factura
                  <input
                    required
                    type="date"
                    min={date}
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                  />
                </label>
              )}
              {kind === "payment" && (
                <label>
                  Medio de pago
                  <select
                    aria-label="Medio de pago"
                    value={method}
                    onChange={(e) => setMethod(e.target.value)}
                  >
                    {Object.entries(SUPPLIER_PAYMENTS).map(([key, label]) => (
                      <option key={key} value={key}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
            {kind === "credit" && (
              <>
                <fieldset className="admin-fieldset">
                  <legend>Factura de origen opcional</legend>
                  <label>
                    Buscar factura de origen
                    <input
                      value={search}
                      onChange={(e) => {
                        setSearch(e.target.value);
                        setPage(1);
                      }}
                    />
                  </label>
                  <label>
                    Factura relacionada
                    <select
                      aria-label="Factura relacionada"
                      disabled={invoiceLoading}
                      value={invoiceId}
                      onChange={(e) => {
                        const id = e.target.value;
                        setInvoiceId(id);
                        setSelectedInvoice(
                          invoiceRows.items.find(
                            (row) => String(row.id) === id,
                          ) ?? null,
                        );
                      }}
                    >
                      <option value="">Sin factura específica</option>
                      {selectedInvoice &&
                        !invoiceRows.items.some(
                          (row) => row.id === selectedInvoice.id,
                        ) && (
                          <option value={selectedInvoice.id}>
                            {selectedInvoice.number}
                          </option>
                        )}
                      {invoiceRows.items.map((row) => (
                        <option key={row.id} value={row.id}>
                          {row.number} · {price(row.amount)}
                        </option>
                      ))}
                    </select>
                  </label>
                  {invoiceLoading && <p role="status">Consultando facturas…</p>}
                  {invoiceError && <p role="alert">{invoiceError}</p>}
                  <div className="admin-pagination">
                    <button
                      type="button"
                      disabled={page === 1 || invoiceLoading}
                      onClick={() => setPage((v) => v - 1)}
                    >
                      Facturas anteriores
                    </button>
                    <span>
                      Página {page} de{" "}
                      {Math.max(1, Math.ceil(invoiceRows.total / 10))}
                    </span>
                    <button
                      type="button"
                      disabled={
                        page * 10 >= invoiceRows.total || invoiceLoading
                      }
                      onClick={() => setPage((v) => v + 1)}
                    >
                      Más facturas
                    </button>
                  </div>
                </fieldset>
                <label>
                  Motivo de la nota
                  <textarea
                    required
                    maxLength={250}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                  />
                </label>
              </>
            )}
          </fieldset>
          <div className="admin-actions">
            <button
              className="admin-primary"
              type="submit"
              disabled={operation.busy}
            >
              <strong>
                {operation.busy
                  ? "Registrando…"
                  : operation.pending
                    ? "Reintentar mismo movimiento"
                    : `Confirmar ${SUPPLIER_KINDS[kind].toLowerCase()}`}
              </strong>
            </button>
            <button type="button" disabled={operation.frozen} onClick={onClose}>
              Cerrar formulario
            </button>
          </div>
          <div
            ref={feedback}
            tabIndex={-1}
            className="invoice-confirmation-feedback"
          >
            <OperationFeedback operation={operation} />
            {notice && (
              <p role="status" className="invoice-success">
                <strong>{notice}</strong>
              </p>
            )}
          </div>
        </form>
      </section>
    </Modal>
  );
}
