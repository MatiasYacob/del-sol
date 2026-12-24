// #==========# COTIZACIÓN CON GRILLA COMPARTIDA Y PRECIOS CONSERVADOS #==========#
import { useState } from "react";
import type { FormEvent } from "react";
import { Modal } from "../components/Modal";
import {
  InvoiceCustomer,
  InvoiceGrid,
  emptySaleLine,
  inspectSaleLines,
} from "../sales/InvoiceGrid";
import type { SaleDraftLine } from "../sales/InvoiceGrid";
import {
  useSafeOperation,
  OperationFeedback,
  exactAmount,
} from "../sales/commerce-ui";
import { price } from "../products/api";
import type { RequestApi, Product } from "../products/api";
import type { Client } from "../clients/api";
import type { Quote, QuoteKind } from "./api";
import { quoteToday } from "./api";
function savedClient(quote: Quote | null): Client | null {
  return quote?.clientId
    ? {
        id: quote.clientId,
        name: quote.recipientName,
        cuit: quote.cuit,
        address: quote.address,
        phone: "",
        email: "",
        zoneId: 0,
        zone: "",
        active: true,
        accountId: 0,
        balance: "0.00",
        overdue: false,
        overdueBalance: "0.00",
        debtAgeDays: null,
        oldestDebtAt: null,
        nextDueAt: null,
        nextDueAmount: null,
        daysUntilNextDue: null,
      }
    : null;
}
function existingRows(quote: Quote | null): SaleDraftLine[] {
  return quote
    ? quote.items.map((line) => ({
        key: crypto.randomUUID(),
        product: {
          id: line.productId,
          code: line.code,
          name: line.name,
          brandId: line.brandId,
          brand: null,
          active: true,
          retailPrice:
            quote.kind === "retail" ? line.unitPrice : line.currentRetailPrice,
          wholesalePrice:
            quote.kind === "wholesale"
              ? line.unitPrice
              : line.currentWholesalePrice,
          purchasePrice: null,
        },
        quantity: String(line.quantity),
        discount: line.discount,
      }))
    : [emptySaleLine()];
}
export function QuoteForm({
  request,
  quote,
  locals,
  close,
  saved,
}: {
  request: RequestApi;
  quote: Quote | null;
  locals: number[];
  close: () => void;
  saved: (id: number) => void;
}) {
  const [kind, setKind] = useState<QuoteKind>(quote?.kind ?? "retail"),
    [client, setClient] = useState<Client | null>(() => savedClient(quote)),
    [recipientName, setRecipientName] = useState(
      quote?.recipientName ?? "Consumidor final",
    ),
    [address, setAddress] = useState(quote?.address ?? ""),
    [cuit, setCuit] = useState(quote?.cuit ?? ""),
    [date, setDate] = useState(quote?.date ?? quoteToday()),
    [local, setLocal] = useState(String(quote?.local ?? locals[0] ?? "")),
    [validUntil, setValidUntil] = useState(quote?.validUntil ?? ""),
    [note, setNote] = useState(quote?.note ?? ""),
    [rows, setRows] = useState<SaleDraftLine[]>(() => existingRows(quote)),
    [error, setError] = useState("");
  const operation = useSafeOperation((path, options) =>
      request(path, { ...options, method: quote ? "PATCH" : "POST" }),
    ),
    summary = inspectSaleLines(rows, kind);
  // Una línea ya cotizada mantiene el precio de su modalidad original al editar.
  function normalizedRows(next: SaleDraftLine[]) {
    return next.map((row) => {
      if (!row.product || !quote) return row;
      const old = quote.items.find((x) => x.productId === row.product!.id);
      if (!old) return row;
      return {
        ...row,
        product: {
          ...row.product,
          retailPrice:
            quote.kind === "retail" ? old.unitPrice : old.currentRetailPrice,
          wholesalePrice:
            quote.kind === "wholesale"
              ? old.unitPrice
              : old.currentWholesalePrice,
        } as Product,
      };
    });
  }
  async function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    if (!summary.valid || !local || (kind === "wholesale" && !client)) {
      setError(
        "Revisá los productos, las cantidades, el local y el cliente mayorista.",
      );
      return;
    }
    const result = await operation.run<{ id: number }>(
      quote ? `/presupuestos/${quote.id}` : "/presupuestos",
      {
        kind,
        clientId: client?.id ?? null,
        recipientName,
        address,
        cuit: cuit || null,
        local: Number(local),
        date,
        validUntil: validUntil || null,
        note,
        items: summary.items.map((r) => ({
          productId: r.product.id,
          quantity: r.quantity,
          discount: r.discount,
        })),
        requestId: crypto.randomUUID(),
        ...(quote ? { version: quote.version } : {}),
      },
    );
    if (result) saved(result.id);
  }
  return (
    <Modal
      label={quote ? "Editar presupuesto" : "Nuevo presupuesto"}
      className="quote-editor"
      wide
      busy={operation.busy}
      onClose={close}
    >
      <h2>{quote ? `Editar ${quote.number}` : "Nuevo presupuesto"}</h2>
      <p>
        Esta cotización no modifica stock, caja, ventas ni cuentas corrientes.
      </p>
      <form onSubmit={submit}>
        <fieldset className="admin-fieldset" disabled={operation.frozen}>
          <div className="admin-form-grid">
            <label>
              Modalidad
              <select
                aria-label="Modalidad del presupuesto"
                value={kind}
                onChange={(e) => {
                  const v = e.target.value as QuoteKind;
                  setKind(v);
                  setRows((r) => normalizedRows(r));
                }}
              >
                <option value="retail">Minorista</option>
                <option value="wholesale">Mayorista</option>
              </select>
            </label>
            <label>
              Local del presupuesto
              <select
                required
                aria-label="Local del presupuesto"
                value={local}
                onChange={(e) => setLocal(e.target.value)}
              >
                <option value="">Seleccionar…</option>
                {locals.map((n) => (
                  <option key={n} value={n}>
                    Local {n}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Fecha del presupuesto
              <input
                type="date"
                required
                max={quoteToday()}
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </label>
            <label>
              Válido hasta (opcional)
              <input
                type="date"
                min={date}
                value={validUntil}
                onChange={(e) => setValidUntil(e.target.value)}
              />
            </label>
          </div>
          <InvoiceCustomer
            request={request}
            value={client}
            onChange={setClient}
            disabled={operation.frozen}
            optional={kind === "retail"}
            emptyCaption={
              kind === "retail"
                ? "Podés indicar un destinatario sin vincular una cuenta."
                : "Seleccioná el cliente para este presupuesto."
            }
          />
          {!client && (
            <div className="admin-form-grid">
              <label>
                Destinatario
                <input
                  required
                  maxLength={50}
                  value={recipientName}
                  onChange={(e) => setRecipientName(e.target.value)}
                />
              </label>
              <label>
                Dirección del destinatario
                <input
                  maxLength={50}
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                />
              </label>
              <label>
                CUIT del destinatario (opcional)
                <input
                  maxLength={19}
                  inputMode="numeric"
                  pattern="[0-9]{1,19}"
                  value={cuit}
                  onChange={(e) => setCuit(e.target.value)}
                />
              </label>
            </div>
          )}
          {quote && (
            <p className="field-hint">
              Las líneas existentes conservan el precio cotizado para la misma
              modalidad. Los productos agregados y un cambio de modalidad toman
              el precio correspondiente. Los datos del mismo cliente se
              conservan.
            </p>
          )}
          <InvoiceGrid
            documentLabel="Detalle del presupuesto"
            request={request}
            kind={kind}
            rows={rows}
            onChange={(v) => setRows(normalizedRows(v))}
            disabled={operation.frozen}
          />
          <label>
            Observación del presupuesto
            <textarea
              maxLength={250}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </label>
        </fieldset>
        <dl className="sales-summary">
          <div>
            <dt>Bonificación</dt>
            <dd>{price(exactAmount(summary.discounts))}</dd>
          </div>
          <div>
            <dt>Total presupuestado</dt>
            <dd>{price(exactAmount(summary.total))}</dd>
          </div>
        </dl>
        {error && <p role="alert">{error}</p>}
        <OperationFeedback operation={operation} />
        <div className="admin-actions">
          <button
            type="submit"
            className="admin-primary"
            disabled={operation.busy || !locals.length}
          >
            {operation.pending
              ? "Reintentar mismo presupuesto"
              : "Guardar presupuesto"}
          </button>
          <button type="button" disabled={operation.busy} onClick={close}>
            Cancelar presupuesto
          </button>
        </div>
      </form>
    </Modal>
  );
}
export function CancelQuote({
  request,
  quote,
  close,
  saved,
}: {
  request: RequestApi;
  quote: Quote;
  close: () => void;
  saved: () => void;
}) {
  const [reason, setReason] = useState(""),
    operation = useSafeOperation(request);
  return (
    <Modal label="Anular presupuesto" onClose={close} busy={operation.busy}>
      <h2>Anular {quote.number}</h2>
      <p>
        El documento se conserva con su motivo de anulación. No se modifican
        stock ni saldos.
      </p>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (
            await operation.run(`/presupuestos/${quote.id}/anular`, {
              reason,
              version: quote.version,
              requestId: crypto.randomUUID(),
            })
          )
            saved();
        }}
      >
        <fieldset className="admin-fieldset" disabled={operation.frozen}>
          <label>
            Motivo de anulación
            <input
              required
              maxLength={250}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </label>
        </fieldset>
        <OperationFeedback operation={operation} />
        <div className="admin-actions">
          <button type="submit" disabled={operation.busy}>
            {operation.pending
              ? "Reintentar misma anulación"
              : "Confirmar anulación"}
          </button>
          <button type="button" disabled={operation.busy} onClick={close}>
            Cancelar
          </button>
        </div>
      </form>
    </Modal>
  );
}
