// #==========# FORMULARIOS EN VENTANAS CON REINTENTO DEL MISMO UUID #==========#
import { useState } from "react";
import type { FormEvent } from "react";
import { Modal } from "../components/Modal";
import { useSafeOperation, OperationFeedback } from "../sales/commerce-ui";
import type { RequestApi } from "../products/api";
import { PurchasePicker } from "./PurchasePicker";
import type { Order, Receipt } from "./api";
import { today } from "./api";
export function OrderForm({
  request,
  order,
  close,
  saved,
}: {
  request: RequestApi;
  order: Order | null;
  close: () => void;
  saved: (id: number) => void;
}) {
  const [supplier, setSupplier] = useState({
      id: order?.supplierId ?? 0,
      name: order?.supplierName ?? "",
    }),
    [number, setNumber] = useState(String(order?.number ?? "")),
    [date, setDate] = useState(order?.date ?? today()),
    [items, setItems] = useState(
      order?.items.map((r) => ({
        productId: r.productId,
        code: r.code,
        name: r.name,
        quantity: String(r.quantity),
      })) ?? [],
    ),
    [error, setError] = useState("");
  const operation = useSafeOperation((path, options) =>
    request(path, { ...options, method: order ? "PATCH" : "POST" }),
  );
  async function confirm(e: FormEvent) {
    e.preventDefault();
    setError("");
    if (!supplier.id || !items.length) {
      setError("Seleccioná proveedor y al menos un producto.");
      return;
    }
    const result = await operation.run<{ id: number }>(
      order ? `/compras/${order.id}` : "/compras",
      {
        supplierId: supplier.id,
        number: Number(number),
        date,
        items: items.map((r) => ({
          productId: r.productId,
          quantity: Number(r.quantity),
        })),
        requestId: crypto.randomUUID(),
        ...(order ? { version: order.version } : {}),
      },
    );
    if (result) saved(result.id);
  }
  return (
    <Modal
      label={order ? "Editar orden de compra" : "Nueva orden de compra"}
      onClose={close}
      busy={operation.busy}
      wide
    >
      <h2>{order ? "Editar orden de compra" : "Nueva orden de compra"}</h2>
      <p>
        El pedido no modifica stock ni cuenta corriente. La mercadería se
        ingresa al confirmar su recepción.
      </p>
      <form onSubmit={confirm}>
        <fieldset disabled={operation.frozen} className="admin-fieldset">
          <div className="admin-form-grid">
            <label>
              Número de orden
              <input
                required
                type="number"
                min={1}
                max={2147483647}
                step={1}
                value={number}
                onChange={(e) => setNumber(e.target.value)}
              />
            </label>
            <label>
              Fecha del pedido
              <input
                required
                type="date"
                max={today()}
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </label>
          </div>
          <p>
            <strong>Proveedor: {supplier.name || "Sin seleccionar"}</strong>
          </p>
          <PurchasePicker
            request={request}
            path="/proveedores?active=true"
            label="Proveedor"
            onSelect={(v) => setSupplier({ id: v.id, name: v.name ?? "" })}
          />
          <PurchasePicker
            request={request}
            path="/productos?active=true"
            label="Producto"
            onSelect={(v) => {
              if (items.some((r) => r.productId === v.id)) return;
              setItems((r) => [
                ...r,
                {
                  productId: v.id,
                  code: v.code ?? "",
                  name: v.name ?? "",
                  quantity: "1",
                },
              ]);
            }}
          />
          <div className="products-table-wrap">
            <table className="products-table">
              <thead>
                <tr>
                  <th>Producto</th>
                  <th>Cantidad pedida</th>
                  <th>Acciones</th>
                </tr>
              </thead>
              <tbody>
                {items.map((r, i) => (
                  <tr key={r.productId}>
                    <th scope="row">
                      {r.code} · {r.name}
                    </th>
                    <td>
                      <input
                        aria-label={`Cantidad pedida ${r.code}`}
                        required
                        type="number"
                        min={1}
                        max={2147483647}
                        step={1}
                        value={r.quantity}
                        onChange={(e) =>
                          setItems((rows) =>
                            rows.map((v, j) =>
                              j === i ? { ...v, quantity: e.target.value } : v,
                            ),
                          )
                        }
                      />
                    </td>
                    <td>
                      <button
                        type="button"
                        onClick={() =>
                          setItems((rows) =>
                            rows.filter((v) => v.productId !== r.productId),
                          )
                        }
                      >
                        Quitar {r.code}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </fieldset>
        {error && <p role="alert">{error}</p>}
        <OperationFeedback operation={operation} />
        <div className="admin-actions">
          <button
            className="admin-primary"
            disabled={operation.busy}
            type="submit"
          >
            {operation.pending ? "Reintentar misma orden" : "Guardar orden"}
          </button>
          <button type="button" disabled={operation.busy} onClick={close}>
            Cancelar orden
          </button>
        </div>
      </form>
    </Modal>
  );
}
export function ReceiptForm({
  request,
  order,
  locals,
  close,
  saved,
}: {
  request: RequestApi;
  order: Order;
  locals: number[];
  close: () => void;
  saved: (id: number) => void;
}) {
  const [date, setDate] = useState(today()),
    [local, setLocal] = useState(String(locals[0] ?? "")),
    [reference, setReference] = useState(""),
    [note, setNote] = useState(""),
    [invoice, setInvoice] = useState<{ id: number; number: string } | null>(
      null,
    ),
    [amounts, setAmounts] = useState<Record<number, string>>({}),
    [error, setError] = useState("");
  const operation = useSafeOperation(request);
  async function confirm(e: FormEvent) {
    e.preventDefault();
    setError("");
    const items = order.items
      .filter((r) => Number(amounts[r.id] ?? 0) > 0)
      .map((r) => ({ detailId: r.id, quantity: Number(amounts[r.id]) }));
    if (!items.length) {
      setError("Indicá al menos una cantidad recibida.");
      return;
    }
    const result = await operation.run<{ id: number }>(
      `/compras/${order.id}/recepciones`,
      {
        local: Number(local),
        date,
        reference,
        note,
        invoiceId: invoice?.id ?? null,
        items,
        requestId: crypto.randomUUID(),
      },
    );
    if (result) saved(result.id);
  }
  return (
    <Modal
      label="Registrar recepción"
      onClose={close}
      busy={operation.busy}
      wide
    >
      <h2>Recibir orden {order.number}</h2>
      <p>
        <strong>{order.supplierName}</strong>. Registrá solo lo que llegó. Cada
        recepción corresponde a un local.
      </p>
      <form onSubmit={confirm}>
        <fieldset className="admin-fieldset" disabled={operation.frozen}>
          <div className="admin-form-grid">
            <label>
              Local de destino
              <select
                required
                aria-label="Local de destino"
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
              Fecha de recepción
              <input
                required
                type="date"
                min={order.date}
                max={today()}
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </label>
            <label>
              Comprobante de recepción
              <input
                required
                maxLength={50}
                value={reference}
                onChange={(e) => setReference(e.target.value)}
              />
            </label>
            <label>
              Observación
              <input
                maxLength={250}
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            </label>
          </div>
          <div className="products-table-wrap">
            <table className="products-table">
              <thead>
                <tr>
                  <th>Producto</th>
                  <th>Pedido</th>
                  <th>Recibido</th>
                  <th>Pendiente</th>
                  <th>Recibir ahora</th>
                </tr>
              </thead>
              <tbody>
                {order.items.map((r) => (
                  <tr key={r.id}>
                    <th scope="row">
                      {r.code} · {r.name}
                    </th>
                    <td>{r.quantity}</td>
                    <td>{r.received}</td>
                    <td>{r.pending}</td>
                    <td>
                      <input
                        aria-label={`Recibir ${r.code}`}
                        type="number"
                        min={0}
                        max={r.pending}
                        step={1}
                        disabled={Number(r.pending) === 0}
                        value={amounts[r.id] ?? ""}
                        onChange={(e) =>
                          setAmounts((v) => ({ ...v, [r.id]: e.target.value }))
                        }
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p>
            Factura vinculada:{" "}
            <strong>
              {invoice?.number ?? "Sin factura; se puede vincular después"}
            </strong>
          </p>
          <PurchasePicker
            request={request}
            path={`/proveedores/${order.supplierId}/movimientos?kind=invoice`}
            label="Factura"
            onSelect={(v) => setInvoice({ id: v.id, number: v.number ?? "" })}
          />
          {invoice && (
            <button type="button" onClick={() => setInvoice(null)}>
              Quitar vínculo de factura
            </button>
          )}
          <p>
            Vincular una factura existente no vuelve a generar deuda ni registra
            pagos.
          </p>
        </fieldset>
        {error && <p role="alert">{error}</p>}
        <OperationFeedback operation={operation} />
        <div className="admin-actions">
          <button
            type="submit"
            className="admin-primary"
            disabled={operation.busy}
          >
            {operation.pending
              ? "Reintentar misma recepción"
              : "Confirmar recepción"}
          </button>
          <button type="button" disabled={operation.busy} onClick={close}>
            Cancelar recepción
          </button>
        </div>
      </form>
    </Modal>
  );
}
export function CancelOrder({
  request,
  order,
  close,
  saved,
}: {
  request: RequestApi;
  order: Order;
  close: () => void;
  saved: () => void;
}) {
  const [reason, setReason] = useState(""),
    operation = useSafeOperation(request);
  return (
    <Modal label="Anular orden" onClose={close} busy={operation.busy}>
      <h2>Anular orden {order.number}</h2>
      <p>
        Solo se puede anular un pedido sin recepciones. Se conserva su
        historial.
      </p>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (
            await operation.run(`/compras/${order.id}/anular`, {
              reason,
              version: order.version,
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
export function LinkInvoice({
  request,
  receipt,
  close,
  saved,
}: {
  request: RequestApi;
  receipt: Receipt;
  close: () => void;
  saved: () => void;
}) {
  const [invoice, setInvoice] = useState<{ id: number; number: string } | null>(
      null,
    ),
    operation = useSafeOperation(request);
  return (
    <Modal label="Vincular factura" onClose={close} busy={operation.busy}>
      <h2>Factura de recepción {receipt.id}</h2>
      <p>
        Seleccioná una factura ya registrada de {receipt.supplierName}. Esto no
        modifica deuda ni stock. El vínculo confirmado se conserva.
      </p>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (
            invoice &&
            (await operation.run(`/compras/recepciones/${receipt.id}/factura`, {
              invoiceId: invoice.id,
              requestId: crypto.randomUUID(),
            }))
          )
            saved();
        }}
      >
        <PurchasePicker
          disabled={operation.frozen}
          request={request}
          path={`/proveedores/${receipt.supplierId}/movimientos?kind=invoice`}
          label="Factura"
          onSelect={(v) => setInvoice({ id: v.id, number: v.number ?? "" })}
        />
        <p>
          Seleccionada: <strong>{invoice?.number ?? "Ninguna"}</strong>
        </p>
        <OperationFeedback operation={operation} />
        <div className="admin-actions">
          <button type="submit" disabled={!invoice || operation.busy}>
            Vincular factura existente
          </button>
          <button type="button" disabled={operation.busy} onClick={close}>
            Cancelar
          </button>
        </div>
      </form>
    </Modal>
  );
}
