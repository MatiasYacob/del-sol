// #==========# REMITOS MAYORISTAS A CUENTA CORRIENTE #==========#
import { CashSelector, exactAmount } from "./commerce-ui";
import { DocumentButton } from "./SalesDocument";
import { useEffect, useRef, useState } from "react";
import {
  InvoiceCustomer,
  InvoiceGrid,
  emptySaleLine,
  inspectSaleLines,
} from "./InvoiceGrid";
import type { SaleDraftLine } from "./InvoiceGrid";
import { price, ProductRequestError, useProductsApi } from "../products/api";
import { METHODS } from "../clients/api";
import type { Client } from "../clients/api";
import "../administration/administration.css";
import "../products/products.css";
import "../clients/clients.css";

export function SalesPage({
  csrfToken,
  onUnauthorized,
}: {
  csrfToken: string;
  onUnauthorized: () => void;
}) {
  const request = useProductsApi(csrfToken, onUnauthorized);
  const [client, setClient] = useState<Client | null>(null);
  const [draftLines, setDraftLines] = useState<SaleDraftLine[]>(() => [
      emptySaleLine(),
    ]),
    [note, setNote] = useState("");
  const [immediate, setImmediate] = useState(false),
    [tillId, setTillId] = useState(""),
    [method, setMethod] = useState("efectivo");
  const [locals, setLocals] = useState<number[]>([]),
    [local, setLocal] = useState("");
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const [attempt, setAttempt] = useState<Record<string, unknown> | null>(null);
  const [savedId, setSavedId] = useState<number | null>(null);
  const feedback = useRef<HTMLDivElement>(null);
  const uuid = useRef(crypto.randomUUID());
  const frozen = busy || !!attempt;
  // #==========# CONFIRMACIÓN VISIBLE JUNTO AL BOTÓN #==========#
  // Solo un resultado nuevo mueve el foco; escribir otra venta no lo interrumpe.
  useEffect(() => {
    if (notice || error) {
      feedback.current?.focus({ preventScroll: true });
      feedback.current?.scrollIntoView({
        block: "nearest",
        behavior: "instant",
      });
    }
  }, [notice, error]);
  useEffect(() => {
    const abort = new AbortController();
    request<{ locals: number[] }>("/productos/opciones", {
      signal: abort.signal,
    })
      .then((data) => {
        if (!abort.signal.aborted) {
          setLocals(data.locals);
          setLocal(String(data.locals[0] ?? ""));
        }
      })
      .catch((failure) => {
        if (!abort.signal.aborted) setError(failure.message);
      });
    return () => abort.abort();
  }, [request]);
  async function confirm() {
    const payload = attempt ?? {
      ...(immediate
        ? {
            tillId: Number(tillId),
            payments: [
              { amount: exactAmount(estimate), method, reference: "" },
            ],
          }
        : {}),
      clientId: client?.id,
      local: Number(local),
      note,
      items: lines.map((line) => ({
        productId: line.product.id,
        quantity: line.quantity,
        discount: line.discount,
      })),
      requestId: uuid.current,
    };
    setAttempt(payload);
    setBusy(true);
    setError("");
    setNotice("");
    setSavedId(null);
    try {
      const sale = await request<{
        id: number;
        number: string;
        amount: string;
      }>("/ventas", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      setSavedId(sale.id);
      setNotice(
        `Remito ${sale.number} registrado por ${price(sale.amount)}. Stock y cuenta corriente actualizados.`,
      );
      setDraftLines([emptySaleLine()]);
      setNote("");
      setClient(null);
      setAttempt(null);
      uuid.current = crypto.randomUUID();
    } catch (failure) {
      setError((failure as Error).message);
      if (
        failure instanceof ProductRequestError &&
        failure.status >= 400 &&
        failure.status < 500
      )
        setAttempt(null);
    } finally {
      setBusy(false);
    }
  }
  const grid = inspectSaleLines(draftLines, "wholesale"),
    lines = grid.items,
    estimate = grid.total;
  return (
    <section
      className="administration clients invoice-form"
      aria-label="Ventas mayoristas"
    >
      <h2>Nueva venta mayorista</h2>
      <p>
        La venta descuenta stock del local elegido y agrega deuda a la cuenta
        corriente, con vencimiento a 30 días. Los pagos cancelan primero la
        deuda más antigua.
      </p>
      <p className="field-hint">
        Descuentos por producto y cobro opcional al confirmar. Los cobros
        cancelan primero las deudas más antiguas. Remito informativo sin valor
        fiscal.
      </p>
      <div className="invoice-sale-header">
        <InvoiceCustomer
          request={request}
          value={client}
          onChange={setClient}
          disabled={frozen}
        />
        <fieldset className="admin-fieldset" disabled={frozen}>
          <label>
            Local de salida
            <select value={local} onChange={(e) => setLocal(e.target.value)}>
              {locals.map((value) => (
                <option key={value} value={value}>
                  Local {value}
                </option>
              ))}
            </select>
          </label>
        </fieldset>
      </div>
      <InvoiceGrid
        request={request}
        kind="wholesale"
        rows={draftLines}
        onChange={setDraftLines}
        disabled={frozen}
      />
      <p className="field-hint">
        Al confirmar se comprueban precios y existencias del catálogo.
      </p>
      <fieldset className="admin-fieldset" disabled={frozen}>
        <label className="invoice-payment-toggle">
          <input
            type="checkbox"
            checked={immediate}
            onChange={(e) => setImmediate(e.target.checked)}
          />{" "}
          Cobrar el total al confirmar
        </label>
        {immediate && (
          <label>
            Medio del cobro mayorista
            <select
              aria-label="Medio del cobro mayorista"
              value={method}
              onChange={(e) => setMethod(e.target.value)}
            >
              {Object.entries(METHODS).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        )}
      </fieldset>
      {immediate && (
        <CashSelector
          request={request}
          local={Number(local) || undefined}
          value={tillId}
          onChange={setTillId}
          disabled={frozen}
        />
      )}
      <label>
        Observación del remito
        <input
          disabled={frozen}
          maxLength={75}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </label>
      <div className="admin-actions client-form-actions">
        <button
          className="admin-primary"
          type="button"
          aria-busy={busy}
          disabled={
            busy ||
            (!attempt &&
              (!client || !grid.valid || !local || (immediate && !tillId)))
          }
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => void confirm()}
        >
          <strong>
            {busy
              ? "Confirmando…"
              : attempt
                ? "Reintentar misma venta"
                : immediate
                  ? "Confirmar venta y cobro"
                  : "Confirmar venta a cuenta corriente"}
          </strong>
        </button>
      </div>
      <div
        ref={feedback}
        tabIndex={-1}
        className="invoice-confirmation-feedback"
      >
        {error && <p role="alert">{error}</p>}
        {attempt && !busy && (
          <p role="status">
            La respuesta no está confirmada. El reintento conserva la misma
            operación para evitar duplicados. Revisá los remitos antes de
            abandonar esta pantalla.
          </p>
        )}
        {notice && (
          <div className="invoice-success">
            <p role="status">
              <strong>{notice}</strong>
            </p>
            {savedId !== null && (
              <DocumentButton
                request={request}
                kind="wholesale"
                id={savedId}
                label="Ver remito"
              />
            )}
          </div>
        )}
      </div>
    </section>
  );
}
