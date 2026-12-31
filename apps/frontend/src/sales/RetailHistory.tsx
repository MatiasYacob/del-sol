// #==========# PLANILLA MINORISTA: SOLO DENTRO DEL HISTORIAL #==========#
import { useEffect, useState } from "react";
import type { Page, RequestApi } from "../products/api";
import { price, eventDate } from "../products/api";
import {
  BusinessFilters,
  EMPTY_BUSINESS,
  argentinaToday,
  queryString,
} from "./BusinessFilters";
import type { BusinessFilter } from "./BusinessFilters";
import { DocumentButton } from "./SalesDocument";
import {
  RetailCorrectionWindow,
  RetailCorrectionHistory,
} from "./RetailCorrections";
type RetailSummary = {
  sales: string;
  discounts: string;
  returned: string;
  net: string;
};
type Retail = {
  remittanceNumber: string;
  id: number;
  clientName: string;
  amount: string;
  discount: string;
  local: number;
  username: string;
  occurredAt: string;
  returnedAmount: string;
  version: number;
  cancelled: number;
};

export function RetailHistory({
  request,
  onReturn,
  canCorrect,
}: {
  request: RequestApi;
  onReturn: (id: number) => void;
  canCorrect: boolean;
}) {
  const initial = {
    ...EMPTY_BUSINESS,
    from: argentinaToday(),
    to: argentinaToday(),
  };
  const [filters, setFilters] = useState<BusinessFilter>(initial),
    [page, setPage] = useState(1),
    [reload, setReload] = useState(0);
  const [editing, setEditing] = useState<number | null>(null),
    [history, setHistory] = useState<number | null>(null),
    [notice, setNotice] = useState("");
  const [rows, setRows] = useState<Page<Retail> & { summary?: RetailSummary }>({
      items: [],
      total: 0,
      page: 1,
      pageSize: 10,
    }),
    [loading, setLoading] = useState(true),
    [listError, setListError] = useState("");
  useEffect(() => {
    const abort = new AbortController();
    setLoading(true);
    setListError("");
    request<Page<Retail> & { summary: RetailSummary }>(
      "/ventas-minoristas?" + queryString(filters, page),
      { signal: abort.signal },
    )
      .then((data) => {
        if (!abort.signal.aborted) setRows(data);
      })
      .catch((error) => {
        if (!abort.signal.aborted) setListError(error.message);
      })
      .finally(() => {
        if (!abort.signal.aborted) setLoading(false);
      });
    return () => abort.abort();
  }, [request, filters, page, reload]);
  return (
    <section
      className="administration clients"
      aria-label="Historial de ventas minoristas"
    >
      <h3>Remitos minoristas · planilla diaria</h3>
      {notice && (
        <p role="status" className="sales-success">
          <strong>{notice}</strong>
        </p>
      )}
      <BusinessFilters
        request={request}
        initial={initial}
        onApply={(value) => {
          setFilters(value);
          setPage(1);
          setReload((v) => v + 1);
        }}
      />
      <button onClick={() => setReload((v) => v + 1)}>
        Actualizar planilla
      </button>
      {loading && <p role="status">Consultando ventas…</p>}
      {listError && <p role="alert">{listError}</p>}
      {!loading && !listError && (
        <>
          <p>{rows.total} ventas encontradas</p>
          {rows.summary && (
            <dl className="sales-summary">
              <div>
                <dt>Ventas consultadas</dt>
                <dd>{price(rows.summary.sales)}</dd>
              </div>
              <div>
                <dt>Descuentos</dt>
                <dd>{price(rows.summary.discounts)}</dd>
              </div>
              <div>
                <dt>Devuelto de estas ventas</dt>
                <dd>{price(rows.summary.returned)}</dd>
              </div>
              <div>
                <dt>Neto vigente</dt>
                <dd>{price(rows.summary.net)}</dd>
              </div>
            </dl>
          )}
          <div className="products-table-wrap">
            <table className="products-table sales-history-table">
              <thead>
                <tr>
                  {[
                    "Remito / Venta",
                    "Fecha",
                    "Local",
                    "Usuario",
                    "Cliente",
                    "Total",
                    "Devoluciones",
                    "Estado",
                    "Acciones",
                  ].map((label) => (
                    <th key={label}>{label}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.items.map((row) => (
                  <tr key={row.id}>
                    <th scope="row">
                      {row.remittanceNumber}
                      <small>Venta {row.id}</small>
                    </th>
                    <td>{eventDate(row.occurredAt)}</td>
                    <td>{row.local}</td>
                    <td>{row.username}</td>
                    <td>{row.clientName}</td>
                    <td>
                      {price(row.amount)}
                      {Boolean(row.cancelled) && (
                        <small>Sin efecto en totales</small>
                      )}
                    </td>
                    <td>{price(row.returnedAmount)}</td>
                    <td>
                      <strong>
                        {row.cancelled
                          ? "ANULADA"
                          : row.version
                            ? "Corregida"
                            : "Original"}
                      </strong>
                      <small>Versión {row.version}</small>
                    </td>
                    <td className="sales-history-actions">
                      <div className="sales-history-action-grid">
                        <DocumentButton
                          request={request}
                          kind="retail"
                          id={row.id}
                        />
                        <button
                          disabled={Boolean(row.cancelled)}
                          aria-label={`Devolver venta ${row.id}`}
                          onClick={() => onReturn(row.id)}
                        >
                          <strong>Devolver</strong>
                        </button>
                        {canCorrect && !row.cancelled && (
                          <button
                            disabled={Number(row.returnedAmount) > 0}
                            onClick={() => setEditing(row.id)}
                          >
                            <strong>Corregir / Anular</strong>
                          </button>
                        )}
                        <button
                          aria-label="Historial de cambios"
                          onClick={() => setHistory(row.id)}
                        >
                          <strong>Ver cambios</strong>
                        </button>
                      </div>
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
              Página {page} de {Math.max(1, Math.ceil(rows.total / 10))}
            </span>
            <button
              disabled={page * 10 >= rows.total}
              onClick={() => setPage((v) => v + 1)}
            >
              Siguientes
            </button>
          </div>
        </>
      )}
      {editing !== null && (
        <RetailCorrectionWindow
          key={editing}
          request={request}
          id={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setReload((v) => v + 1);
            setNotice(
              "La venta se actualizó. Podés ver e imprimir el remito desde la ventana o el historial.",
            );
          }}
        />
      )}
      {history !== null && (
        <RetailCorrectionHistory
          request={request}
          id={history}
          onClose={() => setHistory(null)}
        />
      )}
    </section>
  );
}
