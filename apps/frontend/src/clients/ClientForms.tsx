// #==========# DATOS ORIGINALES; EL SALDO SE OPERA POR SEPARADO #==========#
import { useRef, useState } from "react";
import type { FormEvent } from "react";
import type { Client, RequestApi, Zone } from "./api";
import { ClientRequestError, METHODS } from "./api";
import { CashSelector } from "../sales/commerce-ui";
import { ZonePicker } from "./ZonePicker";
export function ClientForm({
  client,
  request,
  busy,
  save,
  cancel,
  changeStatus,
}: {
  client: Client | null;
  changeStatus: () => void;
  request: RequestApi;
  busy: boolean;
  save: (body: unknown) => Promise<void>;
  cancel: () => void;
}) {
  const [zone, setZone] = useState<Zone | null>(
    client ? { id: client.zoneId, description: client.zone } : null,
  );
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!zone) return;
    const data = new FormData(event.currentTarget);
    void save({
      name: String(data.get("name")),
      cuit: String(data.get("cuit") ?? "").trim() || null,
      address: String(data.get("address")),
      phone: String(data.get("phone")),
      email: String(data.get("email")),
      zoneId: zone.id,
    }).catch(() => {});
  }
  return (
    <form onSubmit={submit}>
      <fieldset className="admin-fieldset" disabled={busy}>
        <div className="admin-form-grid">
          <label>
            Nombre o razón social
            <input
              name="name"
              required
              maxLength={50}
              defaultValue={client?.name}
            />
          </label>
          <label>
            CUIT (opcional, solo números)
            <input
              name="cuit"
              inputMode="numeric"
              pattern="[0-9]{1,19}"
              maxLength={19}
              defaultValue={client?.cuit ?? ""}
            />
          </label>
          <label>
            Dirección
            <input
              name="address"
              required
              maxLength={50}
              defaultValue={client?.address}
              autoComplete="street-address"
            />
          </label>
          <label>
            Teléfono
            <input
              name="phone"
              required
              type="tel"
              maxLength={50}
              defaultValue={client?.phone}
              autoComplete="tel"
            />
          </label>
          <label>
            Correo electrónico
            <input
              name="email"
              required
              type="email"
              maxLength={50}
              defaultValue={client?.email}
              autoComplete="email"
            />
          </label>
        </div>
        <ZonePicker
          request={request}
          value={zone}
          onChange={setZone}
          busy={busy}
        />
        <p className="field-hint">
          {client
            ? "Editar los datos conserva la cuenta, sus pagos y el saldo."
            : "Se creará el cliente activo con su cuenta corriente en cero. La carga de deuda inicial se realiza desde la cuenta, con los permisos correspondientes."}{" "}
          El cliente se asigna a una zona; las subzonas se administran como
          catálogo.
        </p>
        <div className="admin-actions">
          <button type="submit" className="admin-primary" disabled={!zone}>
            <strong>Guardar cliente</strong>
          </button>
          <button type="button" onClick={cancel}>
            <strong>Cancelar</strong>
          </button>
        </div>
        {client && (
          <section
            className="client-status-settings"
            aria-label="Estado del cliente"
          >
            <h3>Estado del cliente: {client.active ? "Activo" : "Baja"}</h3>
            <p>
              {client.active
                ? "La baja conserva los datos y movimientos. Solo se permite cuando el saldo está en cero."
                : "Reactivá el cliente para volver a registrar operaciones."}
            </p>
            <button type="button" onClick={changeStatus}>
              <strong>{client.active ? "Dar de baja" : "Reactivar"}</strong>
            </button>
          </section>
        )}
      </fieldset>
    </form>
  );
}
export function ZoneForm({
  zone,
  subzone,
  request,
  busy,
  save,
  cancel,
}: {
  zone: Zone | null;
  subzone: boolean;
  request: RequestApi;
  busy: boolean;
  save: (body: unknown) => Promise<void>;
  cancel: () => void;
}) {
  const [parent, setParent] = useState<Zone | null>(
    zone?.zoneId
      ? { id: zone.zoneId, description: zone.zone ?? `Zona #${zone.zoneId}` }
      : null,
  );
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (subzone && !parent) return;
        const data = new FormData(event.currentTarget);
        void save({
          description: String(data.get("description")),
          ...(subzone ? { zoneId: parent!.id } : {}),
        }).catch(() => {});
      }}
    >
      <fieldset className="admin-fieldset" disabled={busy}>
        <label>
          {subzone ? "Descripción de subzona" : "Descripción de zona"}
          <input
            name="description"
            required
            maxLength={50}
            defaultValue={zone?.description}
          />
        </label>
        {subzone && (
          <ZonePicker
            request={request}
            value={parent}
            onChange={setParent}
            busy={busy}
          />
        )}
        <div className="admin-actions client-form-actions">
          <button
            className="admin-primary"
            type="submit"
            disabled={subzone && !parent}
          >
            Guardar {subzone ? "subzona" : "zona"}
          </button>
          <button type="button" onClick={cancel}>
            Cancelar
          </button>
        </div>
      </fieldset>
    </form>
  );
}

export function FinancialForm({
  payment,
  balance,
  busy,
  save,
  cancel,
  request,
}: {
  request: RequestApi;
  payment: boolean;
  balance: string;
  busy: boolean;
  save: (body: unknown) => Promise<void>;
  cancel: () => void;
}) {
  const [tillId, setTillId] = useState("");
  const uuid = useRef(crypto.randomUUID());
  const [attempt, setAttempt] = useState<Record<string, unknown> | null>(null);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const payload = attempt ?? {
      amount: String(data.get("amount")).trim().replace(",", "."),
      requestId: uuid.current,
      ...(payment
        ? {
            tillId: Number(tillId),
            method: String(data.get("method")),
            reference: String(data.get("reference") ?? ""),
            note: String(data.get("note") ?? ""),
          }
        : { reason: String(data.get("reason")) }),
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
    <form onSubmit={(event) => void submit(event)}>
      {payment && (
        <CashSelector
          request={request}
          value={tillId}
          onChange={setTillId}
          disabled={busy || !!attempt}
        />
      )}
      <fieldset className="admin-fieldset" disabled={busy || !!attempt}>
        <div className="admin-form-grid">
          <label>
            Importe
            <input
              name="amount"
              inputMode="decimal"
              required
              pattern="[0-9]{1,20}([.,][0-9]{1,2})?"
              maxLength={23}
              defaultValue={payment ? balance.replace(".", ",") : ""}
            />
          </label>
          {payment && (
            <label>
              Medio de pago
              <select
                name="method"
                aria-label="Medio de pago"
                defaultValue="efectivo"
              >
                {Object.entries(METHODS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
          )}
          {payment ? (
            <>
              <label>
                Referencia o número de remito (opcional)
                <input name="reference" maxLength={50} />
              </label>
              <label>
                Observación (opcional)
                <input name="note" maxLength={200} />
              </label>
            </>
          ) : (
            <label>
              Motivo del saldo inicial
              <input
                name="reason"
                maxLength={200}
                required
                placeholder="Deuda anterior al uso del sistema"
              />
            </label>
          )}
        </div>
      </fieldset>
      <p className="field-hint">
        {payment
          ? "El pago cancela primero la deuda más antigua, sin cambiar su fecha original. Debe ser positivo y no superar la deuda. La referencia no crea ni vincula un remito todavía."
          : "Carga única de deuda anterior, con importe positivo. Quedará registrada con tu usuario y no podrá repetirse después de registrar pagos."}{" "}
        Usá coma o punto decimal, sin separadores de miles.
      </p>
      {attempt && !busy && (
        <p role="status">
          El intento conserva sus datos para reintentarlo sin duplicarlo. Si
          abandonás una operación sin confirmación, revisá el historial antes de
          iniciar otra.
        </p>
      )}
      <div className="admin-actions">
        <button
          className="admin-primary"
          type="submit"
          disabled={busy || (payment && !tillId && !attempt)}
        >
          {busy
            ? "Confirmando…"
            : attempt
              ? "Reintentar misma operación"
              : payment
                ? "Confirmar pago"
                : "Confirmar saldo inicial"}
        </button>
        <button type="button" disabled={busy} onClick={cancel}>
          Cancelar operación
        </button>
      </div>
    </form>
  );
}
