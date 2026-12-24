// #==========# LISTADOS Y VENTANAS DE PEDIDOS Y RECEPCIONES #==========#
import { useEffect, useState } from "react";
import { Modal } from "../components/Modal";
import { useProductsApi } from "../products/api";
import type { Page } from "../products/api";
import type { Order, Receipt } from "./api";
import { STATES } from "./api";
import {
  OrderForm,
  ReceiptForm,
  CancelOrder,
  LinkInvoice,
} from "./PurchaseForms";
import "../administration/administration.css";
import "../products/products.css";
import "../clients/clients.css";
import "../sales/sales.css";
import "./purchases.css";
const EMPTY = { search: "", state: "all", from: "", to: "" };
export function PurchasesPage({
  csrfToken,
  onUnauthorized,
}: {
  csrfToken: string;
  onUnauthorized: () => void;
}) {
  const request = useProductsApi(csrfToken, onUnauthorized),
    [tab, setTab] = useState<"orders" | "receipts">("orders"),
    [draft, setDraft] = useState(EMPTY),
    [filters, setFilters] = useState(EMPTY),
    [page, setPage] = useState(1),
    [reload, setReload] = useState(0),
    [rows, setRows] = useState<Page<Order | Receipt>>({
      items: [],
      total: 0,
      page: 1,
      pageSize: 10,
    }),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [locals, setLocals] = useState<number[]>([]);
  const [orderId, setOrderId] = useState<number | null>(null),
    [order, setOrder] = useState<Order | null>(null),
    [receiptId, setReceiptId] = useState<number | null>(null),
    [receipt, setReceipt] = useState<Receipt | null>(null),
    [detailError, setDetailError] = useState(""),
    [detailLoading, setDetailLoading] = useState(false),
    [editor, setEditor] = useState<{ order: Order | null } | null>(null),
    [receiving, setReceiving] = useState(false),
    [cancelling, setCancelling] = useState(false),
    [linking, setLinking] = useState(false),
    [printing, setPrinting] = useState(false);
  useEffect(() => {
    const abort = new AbortController();
    request<{ locals: number[] }>("/productos/opciones", {
      signal: abort.signal,
    })
      .then((v) => {
        if (!abort.signal.aborted) setLocals(v.locals);
      })
      .catch((e) => {
        if (!abort.signal.aborted) setError(e.message);
      });
    return () => abort.abort();
  }, [request]);
  useEffect(() => {
    const abort = new AbortController();
    setLoading(true);
    setError("");
    const q = new URLSearchParams({
      ...filters,
      state: tab === "receipts" ? "all" : filters.state,
      page: String(page),
      pageSize: "10",
    });
    request<Page<Order | Receipt>>(
      `/compras${tab === "receipts" ? "/recepciones" : ""}?${q}`,
      { signal: abort.signal },
    )
      .then((v) => {
        if (!abort.signal.aborted) setRows(v);
      })
      .catch((e) => {
        if (!abort.signal.aborted) setError(e.message);
      })
      .finally(() => {
        if (!abort.signal.aborted) setLoading(false);
      });
    return () => abort.abort();
  }, [request, tab, filters, page, reload]);
  useEffect(() => {
    if (orderId === null && receiptId === null) return;
    const abort = new AbortController();
    setDetailLoading(true);
    setDetailError("");
    if (orderId !== null)
      request<Order>(`/compras/${orderId}`, { signal: abort.signal })
        .then((v) => {
          if (!abort.signal.aborted) setOrder(v);
        })
        .catch((e) => {
          if (!abort.signal.aborted) setDetailError(e.message);
        })
        .finally(() => {
          if (!abort.signal.aborted) setDetailLoading(false);
        });
    else
      request<Receipt>(`/compras/recepciones/${receiptId}`, {
        signal: abort.signal,
      })
        .then((v) => {
          if (!abort.signal.aborted) setReceipt(v);
        })
        .catch((e) => {
          if (!abort.signal.aborted) setDetailError(e.message);
        })
        .finally(() => {
          if (!abort.signal.aborted) setDetailLoading(false);
        });
    return () => abort.abort();
  }, [request, orderId, receiptId, reload]);
  function changed(message: string) {
    setNotice(message);
    setReload((v) => v + 1);
  }
  function viewOrder(id: number) {
    setReceiptId(null);
    setReceipt(null);
    setOrder(null);
    setOrderId(id);
  }
  function viewReceipt(id: number) {
    setOrderId(null);
    setOrder(null);
    setReceipt(null);
    setReceiptId(id);
  }
  const canEdit =
    order && order.state === "pending" && order.receipts.length === 0;
  return (
    <section
      className="administration purchases"
      aria-label="Compras y recepción"
    >
      <div className="admin-tabs">
        <button
          aria-pressed={tab === "orders"}
          onClick={() => {
            setTab("orders");
            setPage(1);
          }}
        >
          Órdenes de compra
        </button>
        <button
          aria-pressed={tab === "receipts"}
          onClick={() => {
            setTab("receipts");
            setPage(1);
          }}
        >
          Recepciones de mercadería
        </button>
      </div>
      <p>
        Pedí mercadería y registrá lo que llega a cada local. Las facturas y los
        pagos se gestionan desde Proveedores.
      </p>
      <div className="admin-actions">
        <button
          className="admin-primary"
          onClick={() => setEditor({ order: null })}
        >
          <strong>Nueva orden de compra</strong>
        </button>
        <button onClick={() => setReload((v) => v + 1)}>
          Actualizar compras
        </button>
      </div>
      {notice && <p role="status">{notice}</p>}
      <form
        className="clients-filters"
        onSubmit={(e) => {
          e.preventDefault();
          setFilters({ ...draft });
          setPage(1);
        }}
      >
        <label>
          Buscar proveedor, orden o comprobante
          <input
            maxLength={100}
            value={draft.search}
            onChange={(e) =>
              setDraft((v) => ({ ...v, search: e.target.value }))
            }
          />
        </label>
        {tab === "orders" && (
          <label>
            Estado de la orden
            <select
              aria-label="Estado de la orden"
              value={draft.state}
              onChange={(e) =>
                setDraft((v) => ({ ...v, state: e.target.value }))
              }
            >
              <option value="all">Todas</option>
              {Object.entries(STATES).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        )}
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
        <div className="admin-actions">
          <button type="submit">Buscar compras</button>
          <button
            type="button"
            onClick={() => {
              setDraft(EMPTY);
              setFilters({ ...EMPTY });
              setPage(1);
            }}
          >
            Limpiar filtros
          </button>
        </div>
      </form>
      {loading && <p role="status">Consultando compras…</p>}
      {error && <p role="alert">{error}</p>}
      {!loading && !error && (
        <>
          <p>{rows.total} registros encontrados</p>
          <div className="products-table-wrap">
            <table className="products-table">
              <thead>
                <tr>
                  {(tab === "orders"
                    ? [
                        "Orden",
                        "Proveedor",
                        "Fecha",
                        "Estado",
                        "Pedido / recibido",
                        "Acciones",
                      ]
                    : [
                        "Recepción",
                        "Orden",
                        "Proveedor",
                        "Local",
                        "Fecha",
                        "Factura",
                        "Acciones",
                      ]
                  ).map((t) => (
                    <th key={t}>{t}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.items.map((value) =>
                  tab === "orders"
                    ? (() => {
                        const r = value as Order;
                        return (
                          <tr key={r.id}>
                            <th scope="row">{r.number}</th>
                            <td>{r.supplierName}</td>
                            <td>{r.date}</td>
                            <td>
                              <strong>{STATES[r.state]}</strong>
                            </td>
                            <td>
                              {r.ordered} / {r.received}
                            </td>
                            <td>
                              <button onClick={() => viewOrder(r.id)}>
                                <strong>Ver orden {r.number}</strong>
                              </button>
                            </td>
                          </tr>
                        );
                      })()
                    : (() => {
                        const r = value as Receipt;
                        return (
                          <tr key={r.id}>
                            <th scope="row">{r.reference}</th>
                            <td>{r.orderNumber}</td>
                            <td>{r.supplierName}</td>
                            <td>{r.local}</td>
                            <td>{r.date}</td>
                            <td>{r.invoiceNumber ?? "Sin vincular"}</td>
                            <td>
                              <button onClick={() => viewReceipt(r.id)}>
                                Ver recepción {r.id}
                              </button>
                            </td>
                          </tr>
                        );
                      })(),
                )}
              </tbody>
            </table>
          </div>
          {!rows.items.length && <p>No hay registros para esta consulta.</p>}
          <div className="admin-pagination">
            <button disabled={page === 1} onClick={() => setPage((v) => v - 1)}>
              Compras anteriores
            </button>
            <span>
              Página {page} de {Math.max(1, Math.ceil(rows.total / 10))}
            </span>
            <button
              disabled={page * 10 >= rows.total}
              onClick={() => setPage((v) => v + 1)}
            >
              Más compras
            </button>
          </div>
        </>
      )}
      {orderId !== null && (
        <Modal
          label="Detalle de orden de compra"
          wide
          onClose={() => {
            setOrderId(null);
            setOrder(null);
          }}
        >
          <h2>Orden de compra {order?.number ?? orderId}</h2>
          {notice && <p role="status">{notice}</p>}
          {detailLoading && <p role="status">Consultando detalle…</p>}
          {detailError && <p role="alert">{detailError}</p>}
          {order && !detailLoading && !detailError && (
            <>
              <p>
                <strong>{order.supplierName}</strong> · {order.date} ·{" "}
                {STATES[order.state]}
              </p>
              {order.cancelReason && (
                <p>Motivo de anulación: {order.cancelReason}</p>
              )}
              <div className="admin-actions">
                <button onClick={() => setPrinting(true)}>
                  Imprimir orden / Guardar PDF
                </button>
                {canEdit && (
                  <>
                    <button onClick={() => setEditor({ order })}>
                      Editar orden
                    </button>
                    <button onClick={() => setCancelling(true)}>
                      Anular orden
                    </button>
                  </>
                )}
                {["pending", "partial"].includes(order.state) && (
                  <button
                    className="admin-primary"
                    onClick={() => setReceiving(true)}
                  >
                    <strong>Registrar recepción</strong>
                  </button>
                )}
              </div>
              <div className="products-table-wrap">
                <table className="products-table">
                  <thead>
                    <tr>
                      <th>Producto</th>
                      <th>Pedido</th>
                      <th>Recibido</th>
                      <th>Pendiente</th>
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
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <h3>Recepciones de esta orden</h3>
              {order.receipts.length ? (
                order.receipts.map((r) => (
                  <p key={r.id}>
                    <button onClick={() => viewReceipt(r.id)}>
                      Ver recepción {r.id}
                    </button>{" "}
                    · Local {r.local} · {r.date} · {r.reference}
                  </p>
                ))
              ) : (
                <p>Todavía no se recibió mercadería.</p>
              )}
            </>
          )}
        </Modal>
      )}
      {receiptId !== null && (
        <Modal
          label="Detalle de recepción"
          wide
          onClose={() => {
            setReceiptId(null);
            setReceipt(null);
          }}
        >
          <h2>Recepción {receiptId}</h2>
          {notice && <p role="status">{notice}</p>}
          {detailLoading && <p role="status">Consultando recepción…</p>}
          {detailError && <p role="alert">{detailError}</p>}
          {receipt && !detailLoading && !detailError && (
            <>
              <p>
                <strong>{receipt.supplierName}</strong> · Orden{" "}
                {receipt.orderNumber} · Local {receipt.local} · {receipt.date}
              </p>
              <p>Comprobante: {receipt.reference}</p>
              <p>{receipt.note}</p>
              <p>
                Factura:{" "}
                <strong>{receipt.invoiceNumber ?? "Sin vincular"}</strong>
              </p>
              <div className="admin-actions">
                <button onClick={() => setPrinting(true)}>
                  Imprimir recepción / Guardar PDF
                </button>
                {!receipt.invoiceId && (
                  <button onClick={() => setLinking(true)}>
                    Vincular factura
                  </button>
                )}
                <button onClick={() => viewOrder(receipt.orderId)}>
                  Volver a orden {receipt.orderNumber}
                </button>
              </div>
              <div className="products-table-wrap">
                <table className="products-table">
                  <thead>
                    <tr>
                      <th>Producto</th>
                      <th>Cantidad recibida</th>
                    </tr>
                  </thead>
                  <tbody>
                    {receipt.items?.map((r, i) => (
                      <tr key={i}>
                        <th scope="row">
                          {r.code} · {r.name}
                        </th>
                        <td>{r.quantity}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="field-hint">
                La recepción confirmada se conserva. No genera deuda ni pagos
                automáticamente.
              </p>
            </>
          )}
        </Modal>
      )}
      {editor && (
        <OrderForm
          request={request}
          order={editor.order}
          close={() => setEditor(null)}
          saved={(id) => {
            setEditor(null);
            changed("Orden guardada. No se modificó stock ni deuda.");
            viewOrder(id);
          }}
        />
      )}
      {receiving && order && (
        <ReceiptForm
          request={request}
          order={order}
          locals={locals}
          close={() => setReceiving(false)}
          saved={(id) => {
            setReceiving(false);
            changed(`Recepción ${id} registrada.`);
            viewReceipt(id);
          }}
        />
      )}
      {cancelling && order && (
        <CancelOrder
          request={request}
          order={order}
          close={() => setCancelling(false)}
          saved={() => {
            setCancelling(false);
            changed("Orden anulada; se conserva el historial.");
          }}
        />
      )}
      {linking && receipt && (
        <LinkInvoice
          request={request}
          receipt={receipt}
          close={() => setLinking(false)}
          saved={() => {
            setLinking(false);
            changed("Factura vinculada sin duplicar deuda.");
          }}
        />
      )}
      {printing && (order || receipt) && (
        <Modal
          label="Documento de compra"
          wide
          className="sales-print-root"
          onClose={() => setPrinting(false)}
        >
          <div className="sales-print-tools">
            <button onClick={() => window.print()}>
              Imprimir / Guardar PDF
            </button>
          </div>
          <article className="sales-print-sheet">
            <h1>
              {order
                ? `Orden de compra ${order.number}`
                : `Recepción ${receipt!.id}`}
            </h1>
            <p>
              Distribuidora Del Sol · Documento informativo sin valor fiscal
            </p>
            <p>
              {order?.supplierName ?? receipt!.supplierName} ·{" "}
              {order?.date ?? receipt!.date}
            </p>
            {receipt && (
              <p>
                Orden {receipt.orderNumber} · Local {receipt.local} ·
                Comprobante {receipt.reference}
              </p>
            )}
            {order && <p>Estado: {STATES[order.state]}</p>}
            <table>
              <thead>
                <tr>
                  <th>Producto</th>
                  <th>Cantidad</th>
                </tr>
              </thead>
              <tbody>
                {(order?.items ?? receipt?.items ?? []).map((r, i) => (
                  <tr key={i}>
                    <td>
                      {r.code} · {r.name}
                    </td>
                    <td>{r.quantity}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {receipt?.note && <p>{receipt.note}</p>}
          </article>
        </Modal>
      )}
    </section>
  );
}
