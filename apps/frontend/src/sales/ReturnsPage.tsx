// #==========# DEVOLUCIONES PARCIALES CONTRA EL DOCUMENTO ORIGINAL #==========#
import { useEffect, useState } from "react";
import type { RequestApi, Page } from "../products/api";
import { price, eventDate } from "../products/api";
import { METHODS } from "../clients/api";
import {
  CashSelector,
  exactCents,
  exactAmount,
  useSafeOperation,
  OperationFeedback,
} from "./commerce-ui";
import {
  BusinessFilters,
  EMPTY_BUSINESS,
  queryString,
} from "./BusinessFilters";
import type { BusinessFilter } from "./BusinessFilters";
import { DocumentButton } from "./SalesDocument";
import type { SaleDocument } from "./SalesDocument";
type Note = {
  id: number;
  wholesaleId: number | null;
  retailId: number | null;
  local: number;
  amount: string;
  applied: string;
  reason: string;
  occurredAt: string;
};
export function ReturnsPage({
  request,
  target,
}: {
  request: RequestApi;
  target: { kind: "retail" | "wholesale"; id: number } | null;
}) {
  const [kind, setKind] = useState<"wholesale" | "retail">(
      target?.kind ?? "wholesale",
    ),
    [saleId, setSaleId] = useState(target ? String(target.id) : "");
  const [doc, setDoc] = useState<
      (SaleDocument & { pendingAmount: string }) | null
    >(null),
    [quantities, setQuantities] = useState<
      Record<number, { quantity: string; restock: boolean }>
    >({});
  const [reason, setReason] = useState(""),
    [method, setMethod] = useState("efectivo"),
    [reference, setReference] = useState(""),
    [tillId, setTillId] = useState("");
  const [loading, setLoading] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [reload, setReload] = useState(0),
    [page, setPage] = useState(1),
    [filters, setFilters] = useState<BusinessFilter>(EMPTY_BUSINESS);
  const [notes, setNotes] = useState<Page<Note>>({
      items: [],
      total: 0,
      page: 1,
      pageSize: 10,
    }),
    [listError, setListError] = useState("");
  const operation = useSafeOperation(request);
  async function load(type = kind, id = saleId) {
    const match = type === "retail" ? /^MIN-(\d+)$/i.exec(id.trim()) : null;
    const sourceId = match ? BigInt(match[1]).toString() : id.trim();
    setLoading(true);
    setError("");
    setDoc(null);
    try {
      const data = await request<SaleDocument & { pendingAmount: string }>(
        (type === "wholesale" ? "/ventas/" : "/ventas-minoristas/") + sourceId,
      );
      setDoc(data);
      setQuantities({});
      setTillId("");
    } catch (f) {
      setError((f as Error).message);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    if (target) void load(target.kind, String(target.id));
  }, [target]);
  useEffect(() => {
    const abort = new AbortController();
    setListError("");
    request<Page<Note>>("/notas-credito?" + queryString(filters, page), {
      signal: abort.signal,
    })
      .then((data) => {
        if (!abort.signal.aborted) setNotes(data);
      })
      .catch((f) => {
        if (!abort.signal.aborted) setListError(f.message);
      });
    return () => abort.abort();
  }, [request, filters, page, reload]);
  let total = 0n,
    valid = !!doc && !doc.cancelled,
    chosen = 0;
  for (const line of doc?.items ?? []) {
    const quantity = Number(quantities[line.detailId]?.quantity ?? "0");
    if (
      !Number.isInteger(quantity) ||
      quantity < 0 ||
      quantity > line.quantity - Number(line.returned ?? 0)
    ) {
      valid = false;
      continue;
    }
    if (quantity > 0) {
      chosen++;
      const net = exactCents(line.total!),
        previous = BigInt(line.returned ?? 0),
        count = BigInt(line.quantity);
      total +=
        (net * (previous + BigInt(quantity))) / count -
        (net * previous) / count;
    }
  }
  const pending =
      doc?.kind === "wholesale" ? exactCents(doc.pendingAmount ?? "0.00") : 0n,
    applied = total < pending ? total : pending,
    refund = total - applied;
  return (
    <section
      className="administration clients"
      aria-label="Devoluciones y notas de crédito"
    >
      <h2>Nueva devolución</h2>
      <p>
        Seleccioná la venta original y las unidades que vuelven. La nota de
        crédito conserva el precio y los descuentos originales.
      </p>
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      <OperationFeedback operation={operation} />
      <form
        className="clients-filters"
        onSubmit={(e) => {
          e.preventDefault();
          void load();
        }}
      >
        <label>
          Tipo de venta
          <select
            aria-label="Tipo de venta"
            value={kind}
            disabled={operation.frozen || loading}
            onChange={(e) => {
              setKind(e.target.value as "retail" | "wholesale");
              setDoc(null);
            }}
          >
            <option value="wholesale">Mayorista / Remito</option>
            <option value="retail">Minorista / Remito digital</option>
          </select>
        </label>
        <label>
          Número de remito o venta
          <input
            type="text"
            maxLength={24}
            required
            value={saleId}
            disabled={operation.frozen || loading}
            onChange={(e) => {
              setSaleId(e.target.value);
              setDoc(null);
            }}
          />
        </label>
        <button disabled={loading || operation.frozen} type="submit">
          <strong>Cargar venta original</strong>
        </button>
      </form>
      {loading && <p role="status">Consultando venta…</p>}
      {doc && (
        <>
          <h3>
            {doc.kind === "wholesale" ? "Remito" : "Remito minorista"}{" "}
            {doc.number} · {doc.clientName}
          </h3>
          <p>
            Local {doc.local} · {eventDate(doc.date)} · Total original{" "}
            {price(doc.amount)}
          </p>
          {doc.cancelled && <p role="alert">La venta está anulada.</p>}
          <div className="products-table-wrap">
            <table className="products-table">
              <thead>
                <tr>
                  {[
                    "Producto",
                    "Vendidas",
                    "Devueltas",
                    "Disponibles",
                    "Cantidad a devolver",
                    "Reingresar al stock vendible",
                  ].map((label) => (
                    <th key={label}>{label}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {doc.items.map((line) => (
                  <tr key={line.detailId}>
                    <th scope="row">{line.name}</th>
                    <td>{line.quantity}</td>
                    <td>{line.returned ?? 0}</td>
                    <td>{line.quantity - Number(line.returned ?? 0)}</td>
                    <td>
                      <input
                        aria-label={`Devolver ${line.code}`}
                        type="number"
                        min="0"
                        max={line.quantity - Number(line.returned ?? 0)}
                        step="1"
                        value={quantities[line.detailId]?.quantity ?? "0"}
                        disabled={operation.frozen}
                        onChange={(e) =>
                          setQuantities((v) => ({
                            ...v,
                            [line.detailId]: {
                              quantity: e.target.value,
                              restock: v[line.detailId]?.restock ?? true,
                            },
                          }))
                        }
                      />
                    </td>
                    <td>
                      <input
                        aria-label={`Reingresar ${line.code} al stock`}
                        type="checkbox"
                        checked={quantities[line.detailId]?.restock ?? true}
                        disabled={operation.frozen}
                        onChange={(e) =>
                          setQuantities((v) => ({
                            ...v,
                            [line.detailId]: {
                              quantity: v[line.detailId]?.quantity ?? "0",
                              restock: e.target.checked,
                            },
                          }))
                        }
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="field-hint">
            Desmarcá el reingreso si la mercadería está dañada y no vuelve a
            estar disponible para vender.
          </p>
          <dl className="sales-summary">
            <div>
              <dt>Total a devolver</dt>
              <dd>{price(exactAmount(total))}</dd>
            </div>
            <div>
              <dt>Reducirá la deuda de esta venta</dt>
              <dd>{price(exactAmount(applied))}</dd>
            </div>
            <div>
              <dt>Dinero a reintegrar</dt>
              <dd>{price(exactAmount(refund))}</dd>
            </div>
          </dl>
          <fieldset className="admin-fieldset" disabled={operation.frozen}>
            <label>
              Motivo de la devolución
              <input
                required
                maxLength={200}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </label>
            {refund > 0n && (
              <>
                <label>
                  Medio del reintegro
                  <select
                    aria-label="Medio del reintegro"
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
                <label>
                  Referencia del reintegro
                  <input
                    maxLength={50}
                    value={reference}
                    onChange={(e) => setReference(e.target.value)}
                  />
                </label>
              </>
            )}
          </fieldset>
          {refund > 0n && (
            <CashSelector
              request={request}
              local={doc.local}
              value={tillId}
              onChange={setTillId}
              disabled={operation.frozen}
            />
          )}
          <button
            className="admin-primary"
            disabled={
              operation.busy ||
              (!operation.pending &&
                (!valid ||
                  !chosen ||
                  total <= 0n ||
                  !reason.trim() ||
                  (refund > 0n && !tillId)))
            }
            onClick={async () => {
              const result = await operation.run<{ id: number }>(
                "/notas-credito",
                {
                  kind: doc.kind,
                  saleId: doc.id,
                  items: doc.items
                    .filter(
                      (line) =>
                        Number(quantities[line.detailId]?.quantity ?? 0) > 0,
                    )
                    .map((line) => ({
                      detailId: line.detailId,
                      quantity: Number(quantities[line.detailId].quantity),
                      restock: quantities[line.detailId].restock,
                    })),
                  reason,
                  refunds:
                    refund > 0n
                      ? [{ amount: exactAmount(refund), method, reference }]
                      : [],
                  ...(refund > 0n ? { tillId: Number(tillId) } : {}),
                  requestId: crypto.randomUUID(),
                },
              );
              if (result) {
                setNotice(
                  `Nota de crédito ${result.id} registrada. Stock, cuenta y reintegro actualizados.`,
                );
                setDoc(null);
                setReason("");
                setPage(1);
                setReload((v) => v + 1);
              }
            }}
          >
            <strong>
              {operation.pending
                ? "Reintentar misma devolución"
                : "Confirmar devolución y nota de crédito"}
            </strong>
          </button>
        </>
      )}
      <h2>Notas de crédito informativas</h2>
      <BusinessFilters
        request={request}
        onApply={(value) => {
          setFilters(value);
          setPage(1);
          setReload((v) => v + 1);
        }}
      />
      {listError && <p role="alert">{listError}</p>}
      <p>{notes.total} notas encontradas</p>
      <div className="products-table-wrap">
        <table className="products-table">
          <thead>
            <tr>
              {[
                "Nota",
                "Origen",
                "Fecha",
                "Local",
                "Importe",
                "Aplicado a cuenta",
                "Motivo",
                "Acciones",
              ].map((label) => (
                <th key={label}>{label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {notes.items.map((note) => (
              <tr key={note.id}>
                <th scope="row">{note.id}</th>
                <td>
                  {note.wholesaleId
                    ? `Remito ${note.wholesaleId}`
                    : `Venta minorista ${note.retailId}`}
                </td>
                <td>{eventDate(note.occurredAt)}</td>
                <td>{note.local}</td>
                <td>{price(note.amount)}</td>
                <td>{price(note.applied)}</td>
                <td>{note.reason}</td>
                <td>
                  <DocumentButton
                    request={request}
                    kind="credit"
                    id={note.id}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="admin-pagination">
        <button disabled={page === 1} onClick={() => setPage((v) => v - 1)}>
          Anteriores
        </button>
        <span>
          Página {page} de {Math.max(1, Math.ceil(notes.total / 10))}
        </span>
        <button
          disabled={page * 10 >= notes.total}
          onClick={() => setPage((v) => v + 1)}
        >
          Siguientes
        </button>
      </div>
    </section>
  );
}
