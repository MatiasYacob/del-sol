// #==========# VENTA MINORISTA Y PLANILLA DIARIA #==========#
import { useEffect, useRef, useState } from "react";
import { DocumentButton } from "./SalesDocument";
import { price } from "../products/api";
import type { RequestApi } from "../products/api";
import type { Client } from "../clients/api";
import { METHODS } from "../clients/api";
import {
  InvoiceCustomer,
  InvoiceGrid,
  emptySaleLine,
  inspectSaleLines,
} from "./InvoiceGrid";
import type { SaleDraftLine } from "./InvoiceGrid";
import {
  CashSelector,
  exactAmount,
  exactCents,
  useSafeOperation,
  OperationFeedback,
} from "./commerce-ui";
import type { Till } from "./commerce-ui";
type Payment = { amount: string; method: string; reference: string };
export function RetailPage({ request }: { request: RequestApi }) {
  const [client, setClient] = useState<Client | null>(null),
    [tillId, setTillId] = useState(""),
    [till, setTill] = useState<Till | null>(null);
  const [draftLines, setDraftLines] = useState<SaleDraftLine[]>(() => [
      emptySaleLine(),
    ]),
    [note, setNote] = useState("");
  const [payments, setPayments] = useState<Payment[]>([
    { amount: "", method: "efectivo", reference: "" },
  ]);
  const [notice, setNotice] = useState("");
  const [validation, setValidation] = useState<string[]>([]),
    [savedId, setSavedId] = useState<number | null>(null);
  const feedback = useRef<HTMLDivElement>(null);
  const operation = useSafeOperation(request),
    grid = inspectSaleLines(draftLines, "retail"),
    lines = grid.items,
    estimate = grid.total;
  useEffect(() => {
    setValidation((previous) => (previous.length ? [] : previous));
  }, [draftLines, tillId, payments]);
  useEffect(() => {
    if (notice || operation.error) {
      feedback.current?.focus({ preventScroll: true });
      feedback.current?.scrollIntoView({
        block: "nearest",
        behavior: "instant",
      });
    }
  }, [notice, operation.error]);
  useEffect(() => {
    if (validation.length) {
      feedback.current?.focus({ preventScroll: true });
      feedback.current?.scrollIntoView({
        block: "nearest",
        behavior: "instant",
      });
    }
  }, [validation]);
  function validate() {
    const errors: string[] = [];
    if (!till || !tillId)
      errors.push(
        "Seleccioná una caja abierta en el encabezado. Si no tenés una, abrila desde Caja.",
      );
    grid.details.forEach((line, index) => {
      if (line.error) errors.push(`Fila ${index + 1}: ${line.error}`);
    });
    if (!grid.valid && !grid.details.some((line) => line.error))
      errors.push("El importe total está fuera del rango permitido.");
    if (grid.valid) {
      let sum = 0n,
        validAmounts = true;
      payments.forEach((payment, index) => {
        const value =
          payment.amount.trim() === "" && payments.length === 1
            ? exactAmount(estimate)
            : payment.amount.trim().replace(",", ".");
        if (!/^\d{1,20}(\.\d{1,2})?$/.test(value) || exactCents(value) <= 0n) {
          errors.push(
            `Cobro ${index + 1}: ingresá un importe positivo, sin separadores de miles.`,
          );
          validAmounts = false;
        } else sum += exactCents(value);
      });
      if (validAmounts && sum !== estimate)
        errors.push(
          `Los cobros suman ${price(exactAmount(sum))} y deben cubrir exactamente ${price(exactAmount(estimate))}.`,
        );
    }
    setValidation(errors);
    return errors.length === 0;
  }
  return (
    <section
      className="administration clients invoice-form"
      aria-label="Ventas minoristas"
    >
      <h2>Nueva venta minorista</h2>
      <p>
        El cobro debe cubrir el total. Podés combinar medios de pago. La venta
        se registra en la planilla diaria del local de la caja seleccionada.
      </p>
      <div className="invoice-sale-header">
        <CashSelector
          request={request}
          value={tillId}
          onChange={(id, row) => {
            setTillId(id);
            setTill(row ?? null);
          }}
          disabled={operation.frozen}
        />
        <InvoiceCustomer
          request={request}
          value={client}
          onChange={setClient}
          disabled={operation.frozen}
          optional
        />
      </div>
      <InvoiceGrid
        request={request}
        kind="retail"
        rows={draftLines}
        onChange={setDraftLines}
        disabled={operation.frozen}
      />
      <h3>Medios de cobro</h3>
      <fieldset className="admin-fieldset" disabled={operation.frozen}>
        {payments.map((payment, i) => (
          <div className="admin-form-grid" key={i}>
            <label>
              Medio de cobro {i + 1}
              <select
                aria-label={`Medio de cobro ${i + 1}`}
                value={payment.method}
                onChange={(e) =>
                  setPayments((v) =>
                    v.map((p, index) =>
                      index === i ? { ...p, method: e.target.value } : p,
                    ),
                  )
                }
              >
                {Object.entries(METHODS).map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Importe de cobro {i + 1}
              <input
                inputMode="decimal"
                value={payment.amount}
                placeholder={
                  payments.length === 1 ? "Vacío: cobrar el total" : ""
                }
                onChange={(e) =>
                  setPayments((v) =>
                    v.map((p, index) =>
                      index === i ? { ...p, amount: e.target.value } : p,
                    ),
                  )
                }
              />
            </label>
            <label>
              Referencia de cobro {i + 1}
              <input
                maxLength={50}
                value={payment.reference}
                onChange={(e) =>
                  setPayments((v) =>
                    v.map((p, index) =>
                      index === i ? { ...p, reference: e.target.value } : p,
                    ),
                  )
                }
              />
            </label>
            {payments.length > 1 && (
              <button
                type="button"
                onClick={() =>
                  setPayments((v) => v.filter((_, index) => index !== i))
                }
              >
                Quitar medio {i + 1}
              </button>
            )}
          </div>
        ))}
        <button
          type="button"
          disabled={payments.length >= 10}
          onClick={() =>
            setPayments((v) => [
              ...v,
              { amount: "", method: "transferencia", reference: "" },
            ])
          }
        >
          Agregar otro medio de cobro
        </button>
        <label>
          Observación minorista
          <input
            maxLength={200}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </label>
      </fieldset>
      <button
        className="admin-primary"
        type="button"
        disabled={operation.busy}
        aria-busy={operation.busy}
        onMouseDown={(event) => event.preventDefault()}
        onClick={async () => {
          setNotice("");
          setSavedId(null);
          if (!operation.pending && !validate()) return;
          setValidation([]);
          const result = await operation.run<{
            id: number;
            remittanceNumber: string;
          }>("/ventas-minoristas", {
            clientId: client?.id ?? null,
            local: till?.local,
            tillId: Number(tillId),
            items: lines.map((line) => ({
              productId: line.product.id,
              quantity: line.quantity,
              discount: line.discount,
            })),
            payments: payments.map((p) => ({
              ...p,
              amount:
                p.amount.trim() === "" && payments.length === 1
                  ? exactAmount(estimate)
                  : p.amount.replace(",", "."),
            })),
            note,
            requestId: crypto.randomUUID(),
          });
          if (result) {
            setSavedId(result.id);
            setNotice(
              `Venta minorista ${result.id} registrada. Remito digital ${result.remittanceNumber} generado. Stock, cobros y caja actualizados.`,
            );
            setDraftLines([emptySaleLine()]);
            setClient(null);
            setPayments([{ amount: "", method: "efectivo", reference: "" }]);
            setNote("");
          }
        }}
      >
        <strong>
          {operation.busy
            ? "Confirmando venta…"
            : operation.pending
              ? "Reintentar misma venta minorista"
              : "Confirmar venta minorista"}
        </strong>
      </button>
      <div
        ref={feedback}
        tabIndex={-1}
        className="invoice-confirmation-feedback"
      >
        {validation.length > 0 && (
          <div className="invoice-validation" role="alert">
            <strong>Revisá estos datos para confirmar:</strong>
            <ul>
              {validation.map((message) => (
                <li key={message}>{message}</li>
              ))}
            </ul>
          </div>
        )}
        <OperationFeedback operation={operation} />
        {notice && (
          <div className="invoice-success">
            <p role="status">
              <strong>{notice}</strong>
            </p>
            {savedId !== null && (
              <DocumentButton
                request={request}
                kind="retail"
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
