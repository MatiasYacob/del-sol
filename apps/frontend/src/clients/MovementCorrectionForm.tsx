// #==========# CORRECCIONES EXPLÍCITAS CON MOTIVO Y REINTENTO SEGURO #==========#
import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { ClientRequestError, eventDate, METHODS, money } from "./api";
import { CashSelector } from "../sales/commerce-ui";
import type { RequestApi } from "../products/api";
import type { FinancialMovement } from "./api";

export function MovementCorrectionForm({
  movement,
  cancelling,
  busy,
  save,
  close,
  request,
}: {
  request: RequestApi;
  movement: FinancialMovement;
  cancelling: boolean;
  busy: boolean;
  save: (body: unknown) => Promise<void>;
  close: () => void;
}) {
  const [tillId, setTillId] = useState("");
  const heading = useRef<HTMLHeadingElement>(null),
    uuid = useRef(crypto.randomUUID());
  const [attempt, setAttempt] = useState<Record<string, unknown> | null>(null);
  useEffect(() => {
    heading.current?.focus();
  }, []);
  const current = movement.current;
  const sale = movement.module === "ventas",
    payment = movement.module === "pagos_clientes";
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const payload = attempt ?? {
      ...(payment && tillId ? { tillId: Number(tillId) } : {}),
      mode: cancelling ? "cancel" : "modify",
      expectedVersion: movement.version,
      requestId: uuid.current,
      reason: String(data.get("reason")),
      ...(!cancelling
        ? sale
          ? {
              note: String(data.get("note") ?? ""),
              items: current.items!.map((item) => ({
                productId: item.productId,
                quantity: Number(data.get(`quantity-${item.productId}`)),
              })),
            }
          : {
              amount: String(data.get("amount")).trim().replace(",", "."),
              ...(payment
                ? {
                    method: String(data.get("method")),
                    reference: String(data.get("reference") ?? ""),
                    note: String(data.get("note") ?? ""),
                  }
                : {}),
            }
        : {}),
    };
    setAttempt(payload);
    try {
      await save(payload);
    } catch (error) {
      if (
        error instanceof ClientRequestError &&
        error.status >= 400 &&
        error.status < 500
      )
        setAttempt(null);
    }
  }
  return (
    <section
      className="client-financial-form"
      aria-label="Corrección de movimiento"
    >
      <h3 ref={heading} tabIndex={-1}>
        {cancelling ? "Anular movimiento" : "Modificar movimiento"}
      </h3>
      <p>
        {sale ? "Venta mayorista" : payment ? "Pago" : "Saldo inicial"} ·{" "}
        {eventDate(movement.occurredAt)} · {money(current.amount)}
      </p>
      <p className="field-hint">
        {cancelling
          ? "La anulación revierte el efecto sobre la cuenta y, si es una venta, devuelve las unidades al local original. El registro original se conserva como anulado."
          : "Se conserva la fecha original y se recalculan el saldo y los vencimientos. La corrección queda registrada con tu usuario."}
      </p>
      {payment && (
        <CashSelector
          request={request}
          value={tillId}
          onChange={setTillId}
          disabled={busy || !!attempt}
        />
      )}
      <form onSubmit={(event) => void submit(event)}>
        <fieldset className="admin-fieldset" disabled={busy || !!attempt}>
          {!cancelling && (
            <div className="admin-form-grid">
              {sale ? (
                <>
                  {current.items?.map((item) => (
                    <label key={item.productId}>
                      {item.name} · {money(item.unitPrice)} por unidad
                      <input
                        name={`quantity-${item.productId}`}
                        type="number"
                        min="1"
                        max="2147483647"
                        step="1"
                        required
                        defaultValue={item.quantity}
                      />
                    </label>
                  ))}
                  <label>
                    Observación del remito
                    <input
                      name="note"
                      maxLength={75}
                      defaultValue={current.note ?? ""}
                    />
                  </label>
                  <p className="field-hint">
                    Los importes se recalculan con los precios originales. Para
                    cambiar los productos, anulá el remito y registrá uno
                    correcto desde Ventas.
                  </p>
                </>
              ) : (
                <>
                  <label>
                    Importe corregido
                    <input
                      name="amount"
                      inputMode="decimal"
                      required
                      pattern="[0-9]{1,20}([.,][0-9]{1,2})?"
                      maxLength={23}
                      defaultValue={current.amount.replace(".", ",")}
                    />
                  </label>
                  {payment && (
                    <>
                      <label>
                        Medio de pago
                        <select
                          name="method"
                          aria-label="Medio de pago corregido"
                          defaultValue={current.method ?? "efectivo"}
                        >
                          {Object.entries(METHODS).map(([key, label]) => (
                            <option key={key} value={key}>
                              {label}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label>
                        Referencia corregida
                        <input
                          name="reference"
                          maxLength={50}
                          defaultValue={current.reference ?? ""}
                        />
                      </label>
                      <label>
                        Observación corregida
                        <input
                          name="note"
                          maxLength={200}
                          defaultValue={current.note ?? ""}
                        />
                      </label>
                    </>
                  )}
                </>
              )}
            </div>
          )}
          <label>
            Motivo de la corrección
            <input
              name="reason"
              required
              maxLength={200}
              placeholder="Explicá el error que estás corrigiendo"
            />
          </label>
        </fieldset>
        {attempt && !busy && (
          <p role="status">
            El reintento conserva la misma corrección para evitar aplicarla dos
            veces. Si el movimiento cambió, cerrá este formulario y actualizá la
            cuenta.
          </p>
        )}
        <div className="admin-actions client-form-actions">
          <button className="admin-primary" disabled={busy} type="submit">
            <strong>
              {busy
                ? "Confirmando…"
                : attempt
                  ? "Reintentar misma corrección"
                  : cancelling
                    ? "Confirmar anulación"
                    : "Guardar corrección"}
            </strong>
          </button>
          <button type="button" disabled={busy} onClick={close}>
            <strong>Cancelar corrección</strong>
          </button>
        </div>
      </form>
    </section>
  );
}
