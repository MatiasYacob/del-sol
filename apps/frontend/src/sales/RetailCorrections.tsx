// #==========# VENTANAS DE CORRECCIÓN, CONFIRMACIÓN E HISTORIAL #==========#
import { useEffect, useRef, useState } from "react";
import { Modal } from "../components/Modal";
import type { Client } from "../clients/api";
import { METHODS } from "../clients/api";
import type { Product, RequestApi } from "../products/api";
import { price, eventDate } from "../products/api";
import { InvoiceCustomer, InvoiceGrid, inspectSaleLines } from "./InvoiceGrid";
import type { SaleDraftLine } from "./InvoiceGrid";
import {
  CashSelector,
  exactAmount,
  useSafeOperation,
  OperationFeedback,
} from "./commerce-ui";
import { DocumentButton, type SaleDocument } from "./SalesDocument";

type Payment = {
  id?: number;
  amount: string;
  method: string;
  reference: string;
};
type Snapshot = SaleDocument & {
  version: number;
  payments: Payment[];
  correctionReason: string;
  correctedAt: string | null;
};
type StockEffect = {
  id: number;
  productId: number;
  name: string;
  before: number;
  after: number;
  delta: number;
};
type CashEffect = {
  method: string;
  amount: string;
  type: "ingreso" | "egreso";
};
type Preview = {
  before: Snapshot;
  after: Snapshot;
  stock: StockEffect[];
  cash: CashEffect[];
  tillId: number | null;
  amountDifference: string;
  previewToken: string;
};
type CorrectionBody = {
  version: number;
  cancel: boolean;
  reason: string;
  tillId: number | null;
  requestId: string;
  previewToken?: string;
  clientId?: number | null;
  note?: string;
  items?: { productId: number; quantity: number; discount: string }[];
  payments?: Payment[];
};

function SnapshotView({ title, data }: { title: string; data: Snapshot }) {
  return (
    <section>
      <h4>{title}</h4>
      <p>
        <strong>{data.cancelled ? "ANULADA" : "Vigente"}</strong> ·{" "}
        {data.clientName ?? "Consumidor final"}
      </p>
      <p>
        Total {data.cancelled ? "sin efecto: " : ": "}
        <strong>{price(data.amount)}</strong> · Descuento:{" "}
        {price(data.discount ?? "0.00")}
      </p>
      <div className="products-table-wrap">
        <table className="products-table">
          <thead>
            <tr>
              <th>Producto</th>
              <th>Cantidad</th>
              <th>Precio unitario</th>
              <th>Bonificación %</th>
              <th>Importe</th>
            </tr>
          </thead>
          <tbody>
            {data.items.map((line) => (
              <tr key={line.productId}>
                <th scope="row">
                  {line.code} · {line.name}
                </th>
                <td>{line.quantity}</td>
                <td>{price(line.unitPrice)}</td>
                <td>{line.discount}</td>
                <td>{price(line.total ?? "0.00")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p>Observación: {data.note || "Sin observación"}</p>
      <ul>
        {data.payments.map((p, i) => (
          <li key={i}>
            {METHODS[p.method] ?? p.method}: <strong>{price(p.amount)}</strong>
            {p.reference ? ` · ${p.reference}` : ""}
          </li>
        ))}
      </ul>
      {!data.payments.length && <p>Sin cobros vigentes.</p>}
    </section>
  );
}

function EffectsView({
  stock,
  cash,
  tillId,
}: {
  stock: StockEffect[];
  cash: CashEffect[];
  tillId: number | null;
}) {
  return (
    <section>
      <h4>Efectos de la operación</h4>
      {stock.length ? (
        <ul>
          {stock.map((s) => (
            <li key={s.productId}>
              {s.name}: {s.before} → <strong>{s.after}</strong> (
              {s.delta > 0 ? "+" : ""}
              {s.delta} unidades)
            </li>
          ))}
        </ul>
      ) : (
        <p>Sin cambios en existencias.</p>
      )}
      {cash.length ? (
        <>
          <p>Caja {tillId}: se registran únicamente las diferencias.</p>
          <ul>
            {cash.map((c) => (
              <li key={c.method}>
                <strong>{c.type === "ingreso" ? "Ingreso" : "Egreso"}</strong> ·{" "}
                {METHODS[c.method] ?? c.method}: {price(c.amount)}
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p>Sin movimientos adicionales de caja.</p>
      )}
      <p>Los movimientos y cierres anteriores se conservan.</p>
    </section>
  );
}

export function RetailCorrectionWindow({
  request,
  id,
  onClose,
  onSaved,
}: {
  request: RequestApi;
  id: number;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [sale, setSale] = useState<Snapshot | null>(null),
    [client, setClient] = useState<Client | null>(null),
    [rows, setRows] = useState<SaleDraftLine[]>([]),
    [payments, setPayments] = useState<Payment[]>([]),
    [note, setNote] = useState(""),
    [reason, setReason] = useState(""),
    [tillId, setTillId] = useState(""),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [previewBusy, setPreviewBusy] = useState(false),
    [preview, setPreview] = useState<Preview | null>(null),
    [submission, setSubmission] = useState<CorrectionBody | null>(null),
    [confirmed, setConfirmed] = useState(false),
    [saved, setSaved] = useState<{
      version: number;
      cancelled: boolean;
    } | null>(null),
    [reload, setReload] = useState(0);
  const operation = useSafeOperation(request),
    saving = useRef(false),
    previewing = useRef(false),
    grid = inspectSaleLines(rows, "retail");
  useEffect(() => {
    const abort = new AbortController();
    setLoading(true);
    setError("");
    (async () => {
      const data = await request<Snapshot>(`/ventas-minoristas/${id}`, {
        signal: abort.signal,
      });
      const selected = data.clientId
        ? await request<Client>(`/clientes/${data.clientId}`, {
            signal: abort.signal,
          })
        : null;
      if (abort.signal.aborted) return;
      setSale(data);
      setClient(selected);
      setNote(data.note);
      setPayments(data.payments.map(({ id, ...p }) => p));
      setRows(
        data.items.map((line) => ({
          key: crypto.randomUUID(),
          quantity: String(line.quantity),
          discount: line.discount ?? "0.00",
          product: {
            id: line.productId,
            code: line.code,
            name: line.name,
            retailPrice: line.unitPrice,
            wholesalePrice: null,
            purchasePrice: null,
            brandId: 0,
            brand: null,
            active: true,
          } satisfies Product,
        })),
      );
    })()
      .catch((e) => {
        if (!abort.signal.aborted) setError(e.message);
      })
      .finally(() => {
        if (!abort.signal.aborted) setLoading(false);
      });
    return () => abort.abort();
  }, [request, id, reload]);

  async function prepare(cancel: boolean) {
    if (!sale || previewing.current || operation.frozen) return;
    setError("");
    if (!reason.trim()) {
      setError("Ingresá el motivo de la corrección o anulación.");
      return;
    }
    if (!cancel && !grid.valid) {
      setError("Revisá los productos, cantidades y bonificaciones.");
      return;
    }
    const body: CorrectionBody = {
      version: sale.version,
      cancel,
      reason: reason.trim(),
      tillId: tillId ? Number(tillId) : null,
      requestId: crypto.randomUUID(),
    };
    if (!cancel)
      Object.assign(body, {
        clientId: client?.id ?? null,
        note,
        items: grid.items.map((l) => ({
          productId: l.product.id,
          quantity: l.quantity,
          discount: l.discount,
        })),
        payments: payments.map((p) => ({
          method: p.method,
          reference: p.reference,
          amount: p.amount.trim().replace(",", "."),
        })),
      });
    previewing.current = true;
    setPreviewBusy(true);
    try {
      const result = await request<Preview>(
        `/ventas-minoristas/${id}/correcciones/preview`,
        { method: "POST", body: JSON.stringify(body) },
      );
      setSubmission({ ...body, previewToken: result.previewToken });
      setPreview(result);
      setConfirmed(false);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      previewing.current = false;
      setPreviewBusy(false);
    }
  }
  const locked = operation.frozen || previewBusy;
  return (
    <Modal
      label={`Corregir venta minorista ${sale?.number ?? id}`}
      onClose={onClose}
      busy={locked}
      wide
    >
      <h2>Corrección de venta minorista</h2>
      {loading ? (
        <p role="status">Cargando venta…</p>
      ) : saved ? (
        <div role="status">
          <h3>
            {saved.cancelled ? "Venta anulada" : "Corrección guardada"} ·
            Versión {saved.version}
          </h3>
          <p>La operación quedó registrada con su motivo y sus efectos.</p>
          <DocumentButton
            request={request}
            kind="retail"
            id={id}
            label="Ver / Imprimir remito"
          />
          <button onClick={onClose}>
            <strong>Terminar</strong>
          </button>
        </div>
      ) : sale?.cancelled ? (
        <p>La venta está anulada. Podés consultar el historial de cambios.</p>
      ) : (
        sale && (
          <>
            <p>
              <strong>
                {sale.number} · Versión {sale.version}
              </strong>{" "}
              · {eventDate(sale.date)} · Local {sale.local}
            </p>
            <p>
              La fecha y el local se conservan. Los productos existentes
              mantienen su precio histórico; los nuevos usan el precio minorista
              del catálogo.
            </p>
            {sale.items.some((l) => Number(l.returned) > 0) ? (
              <p role="alert">
                Esta venta tiene devoluciones y no admite correcciones ni
                anulación.
              </p>
            ) : (
              <>
                <InvoiceCustomer
                  request={request}
                  value={client}
                  onChange={setClient}
                  disabled={locked}
                  optional
                />
                <InvoiceGrid
                  request={request}
                  kind="retail"
                  rows={rows}
                  onChange={(next) =>
                    setRows(
                      next.map((row) => {
                        const old = sale.items.find(
                          (l) => l.productId === row.product?.id,
                        );
                        return old && row.product
                          ? {
                              ...row,
                              product: {
                                ...row.product,
                                retailPrice: old.unitPrice,
                              },
                            }
                          : row;
                      }),
                    )
                  }
                  disabled={locked}
                />
                <p>
                  Total propuesto:{" "}
                  <strong>{price(exactAmount(grid.total))}</strong>
                </p>
                <fieldset className="admin-fieldset" disabled={locked}>
                  <legend>Cobros vigentes propuestos</legend>
                  {payments.map((p, i) => (
                    <div className="admin-form-grid" key={i}>
                      <label>
                        Medio de cobro {i + 1}
                        <select
                          value={p.method}
                          onChange={(e) =>
                            setPayments((v) =>
                              v.map((x, j) =>
                                j === i ? { ...x, method: e.target.value } : x,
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
                        Importe {i + 1}
                        <input
                          inputMode="decimal"
                          maxLength={23}
                          value={p.amount}
                          onChange={(e) =>
                            setPayments((v) =>
                              v.map((x, j) =>
                                j === i ? { ...x, amount: e.target.value } : x,
                              ),
                            )
                          }
                        />
                      </label>
                      <label>
                        Referencia {i + 1}
                        <input
                          maxLength={50}
                          value={p.reference}
                          onChange={(e) =>
                            setPayments((v) =>
                              v.map((x, j) =>
                                j === i
                                  ? { ...x, reference: e.target.value }
                                  : x,
                              ),
                            )
                          }
                        />
                      </label>
                      <button
                        type="button"
                        disabled={payments.length === 1}
                        onClick={() =>
                          setPayments((v) => v.filter((_, j) => i !== j))
                        }
                      >
                        <strong>Quitar cobro {i + 1}</strong>
                      </button>
                    </div>
                  ))}
                  <button
                    type="button"
                    disabled={payments.length >= 10}
                    onClick={() =>
                      setPayments((v) => [
                        ...v,
                        { method: "efectivo", amount: "", reference: "" },
                      ])
                    }
                  >
                    Agregar medio de cobro
                  </button>
                  {payments.length === 1 && (
                    <button
                      type="button"
                      disabled={!grid.valid}
                      onClick={() =>
                        setPayments((v) => [
                          { ...v[0], amount: exactAmount(grid.total) },
                        ])
                      }
                    >
                      Usar el total propuesto
                    </button>
                  )}
                  <label>
                    Observación
                    <input
                      maxLength={200}
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                    />
                  </label>
                  <label>
                    Motivo obligatorio
                    <textarea
                      maxLength={200}
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                    />
                  </label>
                </fieldset>
                <CashSelector
                  request={request}
                  value={tillId}
                  local={sale.local}
                  onChange={setTillId}
                  disabled={locked}
                />
                <p>
                  Elegí una caja abierta propia si cambia el importe o la
                  distribución por medio de pago.
                </p>
                <div className="admin-actions">
                  <button disabled={locked} onClick={() => void prepare(false)}>
                    <strong>
                      {previewBusy ? "Preparando…" : "Revisar corrección"}
                    </strong>
                  </button>
                  <button
                    className="danger-button"
                    disabled={locked}
                    onClick={() => void prepare(true)}
                  >
                    <strong>Anular venta</strong>
                  </button>
                </div>
              </>
            )}
          </>
        )
      )}
      {error && <p role="alert">{error}</p>}
      {!loading && !sale && (
        <button onClick={() => setReload((v) => v + 1)}>Volver a cargar</button>
      )}
      {preview && submission && (
        <Modal
          label={
            submission.cancel
              ? "Confirmar anulación de venta"
              : "Confirmar corrección de venta"
          }
          onClose={() => {
            setPreview(null);
            setSubmission(null);
          }}
          busy={operation.frozen}
          wide
        >
          <h3>
            {submission.cancel ? "Revisar anulación" : "Revisar corrección"}
          </h3>
          <p>
            Motivo: <strong>{submission.reason}</strong>
          </p>
          <SnapshotView title="Antes" data={preview.before} />
          <SnapshotView title="Después" data={preview.after} />
          <p>
            Diferencia en el total vigente:{" "}
            <strong>{price(preview.amountDifference)}</strong>
          </p>
          <EffectsView
            stock={preview.stock}
            cash={preview.cash}
            tillId={preview.tillId}
          />
          <label>
            <input
              type="checkbox"
              checked={confirmed}
              disabled={operation.frozen}
              onChange={(e) => setConfirmed(e.target.checked)}
            />
            Revisé los cambios y confirmo{" "}
            {submission.cancel ? "la anulación" : "la corrección"}.
          </label>
          <OperationFeedback operation={operation} />
          <button
            disabled={!confirmed || operation.busy}
            onClick={async () => {
              if (saving.current) return;
              saving.current = true;
              try {
                const result = await operation.run<{
                  version: number;
                  cancelled: boolean;
                }>(`/ventas-minoristas/${id}/correcciones`, submission);
                if (result) {
                  setSaved(result);
                  setPreview(null);
                  setSubmission(null);
                  onSaved();
                }
              } finally {
                saving.current = false;
              }
            }}
          >
            <strong>
              {operation.busy
                ? "Guardando…"
                : operation.pending
                  ? "Reintentar la misma operación"
                  : submission.cancel
                    ? "Confirmar anulación"
                    : "Confirmar corrección"}
            </strong>
          </button>
          <button
            disabled={operation.frozen}
            onClick={() => {
              setPreview(null);
              setSubmission(null);
            }}
          >
            Volver a editar
          </button>
        </Modal>
      )}
    </Modal>
  );
}

export function RetailCorrectionHistory({
  request,
  id,
  onClose,
}: {
  request: RequestApi;
  id: number;
  onClose: () => void;
}) {
  const [data, setData] = useState<{
      items: {
        id: number;
        version: number;
        state: string;
        reason: string;
        editor: string;
        date: string;
        before: Snapshot;
        after: Snapshot;
        effects: {
          stock: StockEffect[];
          cash: CashEffect[];
          tillId: number | null;
        };
      }[];
    } | null>(null),
    [error, setError] = useState(""),
    [reload, setReload] = useState(0);
  useEffect(() => {
    const abort = new AbortController();
    setError("");
    setData(null);
    request<NonNullable<typeof data>>(`/ventas-minoristas/${id}/correcciones`, {
      signal: abort.signal,
    })
      .then((v) => {
        if (!abort.signal.aborted) setData(v);
      })
      .catch((e) => {
        if (!abort.signal.aborted) setError(e.message);
      });
    return () => abort.abort();
  }, [request, id, reload]);
  return (
    <Modal
      label={`Historial de correcciones de venta ${id}`}
      onClose={onClose}
      wide
    >
      <h2>Historial de cambios · Venta {id}</h2>
      {error ? (
        <>
          <p role="alert">{error}</p>
          <button onClick={() => setReload((v) => v + 1)}>Reintentar</button>
        </>
      ) : !data ? (
        <p role="status">Cargando historial…</p>
      ) : !data.items.length ? (
        <p>La venta conserva su versión original. No tiene correcciones.</p>
      ) : (
        data.items.map((k) => (
          <details key={k.id}>
            <summary>
              <strong>
                Versión {k.version} · {k.state}
              </strong>{" "}
              · {eventDate(k.date)} · {k.editor}
            </summary>
            <p>
              Motivo: <strong>{k.reason}</strong>
            </p>
            <SnapshotView title="Antes" data={k.before} />
            <SnapshotView title="Después" data={k.after} />
            <EffectsView {...k.effects} />
          </details>
        ))
      )}
    </Modal>
  );
}
