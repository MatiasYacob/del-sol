// #==========# FILTROS, TOTALES GLOBALES Y EXPORTACIÓN DEL CONJUNTO COMPLETO #==========#
import { useEffect, useState } from "react";
import { Modal } from "../components/Modal";
import type { RequestApi } from "../products/api";
import { eventDate } from "../products/api";
import { ReportDetail, reportValue } from "./ReportDetail";
import { ReportCharts } from "./ReportCharts";
import { REPORTS, defaultFilters, periodReport, stateOptions } from "./api";
import type { ReportData, ReportKind, ReportRow } from "./api";
import "../administration/administration.css";
import "../products/products.css";
import "../clients/clients.css";
import "../sales/sales.css";
import "./reports.css";
export function ReportsPage({
  request,
  roles,
  onUnauthorized,
}: {
  request: RequestApi;
  roles: string[];
  onUnauthorized: () => void;
}) {
  const [kind, setKind] = useState<ReportKind>("ventas"),
    [draft, setDraft] = useState(() => defaultFilters("ventas")),
    [filters, setFilters] = useState(() => defaultFilters("ventas")),
    [page, setPage] = useState(1),
    [reload, setReload] = useState(0),
    [data, setData] = useState<ReportData | null>(null),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [locals, setLocals] = useState<number[]>([]),
    [detail, setDetail] = useState<ReportRow | null>(null),
    [print, setPrint] = useState<ReportData | null>(null),
    [exporting, setExporting] = useState(false);
  const [chartsVisible, setChartsVisible] = useState(true);
  const canPrivate = roles.some((r) =>
    ["administrador_sistema", "administrativo_general"].includes(r),
  );
  const query = (all = false) =>
    new URLSearchParams({
      ...filters,
      page: String(page),
      pageSize: "10",
      ...(all ? { all: "true" } : {}),
    }).toString();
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
    setDetail(null);
    request<ReportData>(
      `/reportes/${kind}?` +
        new URLSearchParams({ ...filters, page: String(page), pageSize: "10" }),
      { signal: abort.signal },
    )
      .then((v) => {
        if (!abort.signal.aborted) setData(v);
      })
      .catch((e) => {
        if (!abort.signal.aborted) {
          setError(e.message);
          setData(null);
        }
      })
      .finally(() => {
        if (!abort.signal.aborted) setLoading(false);
      });
    return () => abort.abort();
  }, [request, kind, filters, page, reload]);
  function choose(value: ReportKind) {
    setKind(value);
    setDraft(defaultFilters(value));
    setFilters(defaultFilters(value));
    setPage(1);
    setData(null);
    setNotice("");
  }
  async function showPrint() {
    setExporting(true);
    setError("");
    try {
      setPrint(await request<ReportData>(`/reportes/${kind}?${query(true)}`));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setExporting(false);
    }
  }
  async function excel() {
    setExporting(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`/api/reportes/${kind}/excel?${query()}`, {
        credentials: "include",
      });
      if (response.status === 401) {
        onUnauthorized();
        return;
      }
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw Error(body?.message ?? "No se pudo generar Excel.");
      }
      const url = URL.createObjectURL(await response.blob());
      const a = document.createElement("a");
      a.href = url;
      a.download = `reporte-${kind}.xlsx`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setNotice(
        "Excel generado con todos los registros filtrados y sus totales.",
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setExporting(false);
    }
  }
  function table(report: ReportData, actions = false) {
    return (
      <div className="products-table-wrap">
        <table className="products-table">
          <thead>
            <tr>
              {report.columns.map((c) => (
                <th key={c.key}>{c.label}</th>
              ))}
              {actions && <th>Detalle</th>}
            </tr>
          </thead>
          <tbody>
            {report.items.map((row, i) => (
              <tr key={i}>
                {report.columns.map((c, j) =>
                  j === 0 ? (
                    <th key={c.key} scope="row">
                      {reportValue(row[c.key], c.type)}
                    </th>
                  ) : (
                    <td
                      key={c.key}
                      className={c.type === "money" ? "product-price" : ""}
                    >
                      {report.kind === "stock" && c.key === "level" ? (
                        <span
                          className={
                            row.level === "Agotado"
                              ? "stock-out"
                              : row.level === "Bajo mínimo"
                                ? "stock-low"
                                : "stock-ok"
                          }
                        >
                          {reportValue(row[c.key], c.type)}
                        </span>
                      ) : (
                        reportValue(row[c.key], c.type)
                      )}
                    </td>
                  ),
                )}
                {actions && (
                  <td>
                    <button onClick={() => setDetail(row)}>
                      <strong>Ver detalle</strong>
                    </button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }
  return (
    <section
      className="administration reports"
      aria-label="Reportes del sistema"
    >
      <h2>Reportes</h2>
      <div className="report-options">
        {REPORTS.filter((r) => !r.private || canPrivate).map((r) => (
          <button
            key={r.kind}
            aria-pressed={r.kind === kind}
            onClick={() => choose(r.kind)}
          >
            <strong>{r.title}</strong>
          </button>
        ))}
      </div>
      <form
        className="clients-filters"
        onSubmit={(e) => {
          e.preventDefault();
          setFilters({ ...draft });
          setPage(1);
        }}
      >
        <label>
          Buscar en el reporte
          <input
            maxLength={100}
            value={draft.search}
            onChange={(e) =>
              setDraft((v) => ({ ...v, search: e.target.value }))
            }
          />
        </label>
        {periodReport(kind) && (
          <>
            <label>
              Desde
              <input
                required
                type="date"
                value={draft.from}
                onChange={(e) =>
                  setDraft((v) => ({ ...v, from: e.target.value }))
                }
              />
            </label>
            <label>
              Hasta
              <input
                required
                type="date"
                min={draft.from}
                value={draft.to}
                onChange={(e) =>
                  setDraft((v) => ({ ...v, to: e.target.value }))
                }
              />
            </label>
          </>
        )}
        {["ventas", "productos", "stock"].includes(kind) && (
          <label>
            Local
            <select
              aria-label="Local del reporte"
              value={draft.local}
              onChange={(e) =>
                setDraft((v) => ({ ...v, local: e.target.value }))
              }
            >
              <option value="">Todos los locales</option>
              {locals.map((n) => (
                <option key={n} value={n}>
                  Local {n}
                </option>
              ))}
            </select>
          </label>
        )}
        {["ventas", "productos"].includes(kind) && (
          <label>
            Modalidad
            <select
              aria-label="Modalidad del reporte"
              value={draft.mode}
              onChange={(e) =>
                setDraft((v) => ({ ...v, mode: e.target.value }))
              }
            >
              <option value="all">Todas</option>
              <option value="retail">Minorista</option>
              <option value="wholesale">Mayorista</option>
            </select>
          </label>
        )}
        {stateOptions[kind] && (
          <label>
            Situación
            <select
              aria-label="Situación del reporte"
              value={draft.state}
              onChange={(e) =>
                setDraft((v) => ({ ...v, state: e.target.value }))
              }
            >
              <option value="all">Todas</option>
              {stateOptions[kind]!.map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
        )}
        {kind === "productos" && (
          <label>
            Orden del ranking
            <select
              aria-label="Ranking de productos"
              value={draft.ranking}
              onChange={(e) =>
                setDraft((v) => ({ ...v, ranking: e.target.value }))
              }
            >
              <option value="top">Más vendidos</option>
              <option value="bottom">Menos vendidos</option>
              <option value="none">Sin ventas</option>
            </select>
          </label>
        )}
        {kind === "deudas-clientes" && (
          <label>
            Zona
            <input
              maxLength={50}
              value={draft.zone}
              onChange={(e) =>
                setDraft((v) => ({ ...v, zone: e.target.value }))
              }
            />
          </label>
        )}
        <div className="admin-actions">
          <button type="submit" className="admin-primary">
            Consultar reporte
          </button>
          <button
            type="button"
            onClick={() => {
              setDraft(defaultFilters(kind));
              setFilters(defaultFilters(kind));
              setPage(1);
            }}
          >
            Limpiar filtros
          </button>
          <button type="button" onClick={() => setReload((v) => v + 1)}>
            Actualizar reporte
          </button>
        </div>
      </form>
      {loading && <p role="status">Consultando reporte…</p>}
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {exporting && (
        <p role="status">Preparando todos los resultados filtrados…</p>
      )}
      {data && !loading && (
        <>
          <h3>{data.title}</h3>
          <p className="report-basis">{data.basis}</p>
          <p>Generado: {eventDate(data.asOf)}</p>
          <dl className="report-summary">
            {data.summary.map((r) => (
              <div key={r.label}>
                <dt>{r.label}</dt>
                <dd>{reportValue(r.value, r.type)}</dd>
              </div>
            ))}
          </dl>
          <div className="admin-actions">
            <button
              type="button"
              aria-expanded={chartsVisible}
              aria-controls="report-charts"
              onClick={() => setChartsVisible((v) => !v)}
            >
              {chartsVisible ? "Ocultar gráficos" : "Mostrar gráficos"}
            </button>
            <button disabled={exporting} onClick={excel}>
              <strong>Descargar Excel</strong>
            </button>
            <button disabled={exporting} onClick={showPrint}>
              <strong>Imprimir / Guardar PDF</strong>
            </button>
          </div>
          <div id="report-charts" hidden={!chartsVisible}>
            <ReportCharts charts={data.charts} />
          </div>
          <p>
            {data.total} registros filtrados. Los totales y las exportaciones
            incluyen el conjunto completo.
          </p>
          {table(data, true)}
          {!data.total && <p>No hay resultados para estos filtros.</p>}
          <div className="admin-pagination">
            <button disabled={page === 1} onClick={() => setPage((v) => v - 1)}>
              Resultados anteriores
            </button>
            <span>
              Página {page} de {Math.max(1, Math.ceil(data.total / 10))}
            </span>
            <button
              disabled={page * 10 >= data.total}
              onClick={() => setPage((v) => v + 1)}
            >
              Más resultados
            </button>
          </div>
        </>
      )}
      {detail && data && (
        <ReportDetail
          request={request}
          report={data}
          row={detail}
          close={() => setDetail(null)}
        />
      )}
      {print && (
        <Modal
          label="Reporte para imprimir"
          wide
          className="sales-print-root report-print-root"
          onClose={() => setPrint(null)}
        >
          <div className="sales-print-tools">
            <button onClick={() => window.print()}>
              Imprimir / Guardar PDF
            </button>
          </div>
          <article className="sales-print-sheet">
            <h1>{print.title}</h1>
            <p>Distribuidora Del Sol · Generado {eventDate(print.asOf)}</p>
            <p>{print.basis}</p>
            <p>
              Filtros: búsqueda {print.filters.search || "Todas"}; desde{" "}
              {print.filters.from || "No corresponde"}; hasta{" "}
              {print.filters.to || "No corresponde"}; local{" "}
              {print.filters.local || "Todos"}; modalidad {print.filters.mode};
              situación {print.filters.state}; zona{" "}
              {print.filters.zone || "Todas"}; ranking {print.filters.ranking}.
            </p>
            <dl className="report-summary">
              {print.summary.map((r) => (
                <div key={r.label}>
                  <dt>{r.label}</dt>
                  <dd>{reportValue(r.value, r.type)}</dd>
                </div>
              ))}
            </dl>
            <p>{print.total} registros filtrados</p>
            <ReportCharts charts={print.charts} />
            {table(print)}
          </article>
        </Modal>
      )}
    </section>
  );
}
