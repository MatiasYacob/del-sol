// #==========# DETALLE DE SOLO CONSULTA; SIN FORMULARIOS DE ESCRITURA #==========#
import { useEffect, useState } from "react";
import { Modal } from "../components/Modal";
import type { RequestApi } from "../products/api";
import { eventDate, price } from "../products/api";
import { DocumentButton } from "../sales/SalesDocument";
import type { ReportData, ReportRow } from "./api";
export function reportValue(value: string | number | null, type: string) {
  if (value === null || value === undefined) return "—";
  return type === "money" ? price(String(value)) : String(value);
}
export function ReportDetail({
  request,
  report,
  row,
  close,
}: {
  request: RequestApi;
  report: ReportData;
  row: ReportRow;
  close: () => void;
}) {
  const [data, setData] = useState<any>(null),
    [page, setPage] = useState(1),
    [loading, setLoading] = useState(false),
    [error, setError] = useState("");
  useEffect(() => {
    let path = "";
    if (report.kind === "deudas-clientes")
      path = `/clientes/${row.clientId}/movimientos?page=${page}&pageSize=10`;
    if (report.kind === "deudas-proveedores")
      path = `/proveedores/${row.supplierId}/movimientos?kind=all&page=${page}&pageSize=10`;
    if (report.kind === "compras") path = `/compras/${row.orderId}`;
    if (!path) return;
    const abort = new AbortController();
    setLoading(true);
    setError("");
    request(path, { signal: abort.signal })
      .then((v) => {
        if (!abort.signal.aborted) setData(v);
      })
      .catch((e) => {
        if (!abort.signal.aborted) setError(e.message);
      })
      .finally(() => {
        if (!abort.signal.aborted) setLoading(false);
      });
    return () => abort.abort();
  }, [request, report.kind, row, page]);
  return (
    <Modal label="Detalle del reporte" wide onClose={close}>
      <h2>{row.name ?? row.number ?? row.recipient ?? "Detalle"}</h2>
      <p>
        {report.title} · Consulta {eventDate(report.asOf)}
      </p>
      <dl className="report-detail-fields">
        {report.columns.map((c) => (
          <div key={c.key}>
            <dt>{c.label}</dt>
            <dd>{reportValue(row[c.key], c.type)}</dd>
          </div>
        ))}
      </dl>
      {report.kind === "ventas" && (
        <DocumentButton
          request={request}
          id={Number(row.sourceId)}
          kind={row.sourceKind as "retail" | "wholesale" | "credit"}
          label="Ver comprobante original"
        />
      )}
      {loading && <p role="status">Consultando movimientos…</p>}
      {error && <p role="alert">{error}</p>}
      {data && !loading && !error && (
        <>
          <h3>
            {report.kind === "compras"
              ? "Productos del pedido"
              : "Movimientos actuales de la cuenta"}
          </h3>
          {report.kind !== "compras" && (
            <p>
              Se consultan al abrir el detalle; pueden existir movimientos
              posteriores a la generación del reporte.
            </p>
          )}
          <div className="products-table-wrap">
            <table className="products-table">
              <thead>
                <tr>
                  {(report.kind === "compras"
                    ? ["Producto", "Pedido", "Recibido", "Pendiente"]
                    : report.kind === "deudas-clientes"
                      ? ["Fecha", "Actividad", "Importe", "Estado"]
                      : ["Número", "Tipo", "Importe", "Pendiente / disponible"]
                  ).map((t) => (
                    <th key={t}>{t}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.items.map((r: any) => (
                  <tr key={r.id + (r.kind ?? "")}>
                    {report.kind === "compras" ? (
                      <>
                        <th scope="row">
                          {r.code} · {r.name}
                        </th>
                        <td>{r.quantity}</td>
                        <td>{r.received}</td>
                        <td>{r.pending}</td>
                      </>
                    ) : report.kind === "deudas-clientes" ? (
                      <>
                        <th scope="row">{eventDate(r.occurredAt)}</th>
                        <td>{r.action}</td>
                        <td>{price(r.current.amount)}</td>
                        <td>
                          {r.cancelled
                            ? "Anulado"
                            : r.version > 0
                              ? "Corregido"
                              : "Vigente"}
                        </td>
                      </>
                    ) : (
                      <>
                        <th scope="row">{r.number}</th>
                        <td>
                          {r.kind === "invoice"
                            ? "Factura"
                            : r.kind === "credit"
                              ? "Nota de crédito"
                              : "Pago"}
                        </td>
                        <td>{price(r.amount)}</td>
                        <td>
                          {r.pending === undefined ? "—" : price(r.pending)}
                        </td>
                      </>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {data.total !== undefined && (
            <div className="admin-pagination">
              <button
                disabled={page === 1}
                onClick={() => setPage((v) => v - 1)}
              >
                Movimientos anteriores
              </button>
              <span>
                Página {page} · {data.total} registros
              </span>
              <button
                disabled={page * 10 >= data.total}
                onClick={() => setPage((v) => v + 1)}
              >
                Más movimientos
              </button>
            </div>
          )}
        </>
      )}
    </Modal>
  );
}
