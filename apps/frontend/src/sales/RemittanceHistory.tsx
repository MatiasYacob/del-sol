// #==========# HISTORIAL DE REMITOS SEPARADO DE LA NUEVA VENTA #==========#
import { useEffect, useState } from "react";
import type { Page, RequestApi } from "../products/api";
import { price, eventDate } from "../products/api";
import {
  BusinessFilters,
  EMPTY_BUSINESS,
  queryString,
} from "./BusinessFilters";
import type { BusinessFilter } from "./BusinessFilters";
import { DocumentButton } from "./SalesDocument";
type Sale = {
  cancelled: boolean;
  id: number;
  number: string;
  clientName: string;
  amount: string;
  local: number;
  occurredAt: string;
};

export function RemittanceHistory({
  request,
  onReturn,
}: {
  request: RequestApi;
  onReturn: (id: number) => void;
}) {
  const [filters, setFilters] = useState<BusinessFilter>(EMPTY_BUSINESS),
    [page, setPage] = useState(1),
    [reload, setReload] = useState(0);
  const [result, setResult] = useState<Page<Sale>>({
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
    request<Page<Sale>>("/ventas?" + queryString(filters, page), {
      signal: abort.signal,
    })
      .then((data) => {
        if (!abort.signal.aborted) setResult(data);
      })
      .catch((failure) => {
        if (!abort.signal.aborted) setListError(failure.message);
      })
      .finally(() => {
        if (!abort.signal.aborted) setLoading(false);
      });
    return () => abort.abort();
  }, [request, filters, page, reload]);
  return (
    <section
      className="administration clients"
      aria-label="Historial de remitos"
    >
      <h3>Remitos mayoristas</h3>
      <BusinessFilters
        request={request}
        onApply={(value) => {
          setFilters(value);
          setPage(1);
          setReload((v) => v + 1);
        }}
      />
      <button onClick={() => setReload((v) => v + 1)}>
        Actualizar remitos
      </button>
      {loading && <p role="status">Consultando remitos…</p>}
      {listError && <p role="alert">{listError}</p>}
      {!loading && !listError && (
        <>
          <p>{result.total} remitos encontrados</p>
          <div className="products-table-wrap">
            <table className="products-table sales-history-table">
              <thead>
                <tr>
                  <th>Número</th>
                  <th>Fecha</th>
                  <th>Cliente</th>
                  <th>Local</th>
                  <th>Total</th>
                  <th>Acciones</th>
                </tr>
              </thead>
              <tbody>
                {result.items.map((sale) => (
                  <tr key={sale.id}>
                    <th scope="row">
                      {sale.number}
                      {sale.cancelled ? <small>Anulado</small> : null}
                    </th>
                    <td>{eventDate(sale.occurredAt)}</td>
                    <td>{sale.clientName}</td>
                    <td>{sale.local}</td>
                    <td>{price(sale.amount)}</td>
                    <td className="sales-history-actions">
                      <div className="sales-history-action-grid">
                        <DocumentButton
                          request={request}
                          kind="wholesale"
                          id={sale.id}
                        />
                        {onReturn && (
                          <button
                            disabled={sale.cancelled}
                            aria-label={`Devolver remito ${sale.number}`}
                            onClick={() => onReturn(sale.id)}
                          >
                            <strong>Devolver</strong>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="admin-pagination">
            <button disabled={page <= 1} onClick={() => setPage((v) => v - 1)}>
              Anteriores
            </button>
            <span>
              Página {page} de {Math.max(1, Math.ceil(result.total / 10))}
            </span>
            <button
              disabled={page * 10 >= result.total}
              onClick={() => setPage((v) => v + 1)}
            >
              Siguientes
            </button>
          </div>
        </>
      )}
    </section>
  );
}
