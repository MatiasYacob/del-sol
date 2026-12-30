import { Modal } from "../components/Modal";
// #==========# HISTORIAL CONSULTABLE SOLO POR ADMINISTRADORES #==========#
import { useCallback, useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import "../administration/administration.css";
import "./audit.css";

type AuditEvent = {
  id: number;
  occurredAt: string;
  actorId: number;
  actorName: string;
  module: string;
  action: string;
  recordId: number;
  result: string;
};
type Detail = AuditEvent & {
  detail: {
    before: Record<string, unknown> | null;
    after: Record<string, unknown> | null;
  };
};
type Filters = {
  search: string;
  user: string;
  from: string;
  to: string;
  module: string;
  action: string;
};
const EMPTY: Filters = {
  search: "",
  user: "",
  from: "",
  to: "",
  module: "",
  action: "",
};
const ACTIONS: Record<string, string> = {
  respaldar: "Respaldo de base de datos",
  restaurar: "Restauración de base de datos",
  descargar: "Descarga de copia",
  verificar: "Verificación de restauración",
  importar: "Importación de copia",
  saldo_inicial: "Saldo inicial",
  pagar: "Pago",
  anular: "Anulación",
  cerrar: "Cierre de caja",
  devolucion: "Devolución",
  crear: "Creación",
  editar: "Edición",
  activar: "Activación",
  desactivar: "Desactivación",
  restablecer_password: "Restablecimiento de contraseña",
  cambiar_password: "Cambio de contraseña propia",
  ingreso: "Ingreso de stock",
  egreso: "Egreso de stock",
};
const MODULES: Record<string, string> = {
  backups: "Backups y restauración",
  presupuestos: "Presupuestos",
  compras: "Compras y recepciones",
  proveedores: "Proveedores",
  facturas_proveedores: "Facturas de proveedores",
  pagos_proveedores: "Pagos a proveedores",
  notas_credito_proveedores: "Notas de crédito de proveedores",
  usuarios: "Usuarios",
  empleados: "Empleados",
  productos: "Productos",
  marcas: "Marcas",
  stock: "Stock",
  clientes: "Clientes",
  zonas: "Zonas",
  subzonas: "Subzonas",
  cuentas_clientes: "Cuentas de clientes",
  pagos_clientes: "Pagos de clientes",
  ventas: "Ventas mayoristas",
  correcciones_clientes: "Correcciones de cuenta",
  caja: "Caja",
  configuracion: "Configuración",
  ventas_minoristas: "Ventas minoristas",
  notas_credito: "Notas de crédito",
};
const FIELDS: Record<string, string> = {
  jobId: "Tarea",
  backupId: "Copia de seguridad",
  safetyId: "Respaldo previo a restauración",
  sourceActorId: "ID del administrador en la base de origen",
  enabled: "Activado",
  hour: "Horario",
  keep: "Copias automáticas a conservar",
  originalEventId: "Movimiento original",
  version: "Versión",
  cancelled: "Anulado",
  movement: "Datos del movimiento",
  input: "Corrección solicitada",
  clientId: "ID de cliente",
  clientName: "Cliente",
  accountId: "Cuenta",
  balance: "Saldo",
  amount: "Importe",
  reference: "Referencia",
  operation: "Operación",
  items: "Productos",
  date: "Fecha",
  note: "Observación",
  username: "Usuario",
  roleId: "ID de rol",
  employeeId: "ID de empleado",
  active: "Activo",
  name: "Nombre",
  surname: "Apellido",
  document: "Documento",
  phone: "Teléfono",
  code: "Código",
  brandId: "ID de marca",
  retailPrice: "Precio minorista",
  wholesalePrice: "Precio mayorista",
  purchasePrice: "Precio de compra",
  description: "Descripción",
  productId: "ID de producto",
  local: "Local",
  stock: "Existencias",
  minimum: "Stock mínimo",
  quantity: "Cantidad",
  reason: "Motivo",
  requestId: "Identificador de operación",
};
const formatTime = (value: string) =>
  new Intl.DateTimeFormat("es-AR", {
    timeZone: "America/Argentina/Buenos_Aires",
    dateStyle: "short",
    timeStyle: "medium",
  }).format(new Date(value));
const displayValue = (value: unknown) =>
  value === null || value === undefined
    ? "Sin dato"
    : typeof value === "boolean"
      ? value
        ? "Sí"
        : "No"
      : typeof value === "object"
        ? JSON.stringify(value)
        : String(value);

// Las fechas rápidas se calculan en la misma zona que los filtros del servidor.
function argentinaDay(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Argentina/Buenos_Aires",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export function AuditPage({ onUnauthorized }: { onUnauthorized: () => void }) {
  const [draft, setDraft] = useState<Filters>(EMPTY);
  const [filters, setFilters] = useState<Filters>(EMPTY);
  const [page, setPage] = useState(1);
  const [reload, setReload] = useState(0);
  const [result, setResult] = useState<{ items: AuditEvent[]; total: number }>({
    items: [],
    total: 0,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<number | null>(null);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [detailError, setDetailError] = useState("");
  const [detailLoading, setDetailLoading] = useState(false);
  const detailHeading = useRef<HTMLHeadingElement>(null);

  const request = useCallback(
    async (path: string, signal: AbortSignal) => {
      let response: Response;
      try {
        response = await fetch("/api/auditoria" + path, {
          credentials: "include",
          signal,
          cache: "no-store",
        });
      } catch (error) {
        if (signal.aborted) throw error;
        throw new Error(
          "No se pudo conectar con el servidor. Intentá nuevamente.",
        );
      }
      if (response.status === 401) {
        onUnauthorized();
        throw new Error("Tu sesión venció. Volvé a ingresar.");
      }
      if (!response.ok) {
        if (response.status === 403)
          throw new Error(
            "Solo el administrador del sistema puede consultar la auditoría.",
          );
        const body = await response.json().catch(() => null);
        throw new Error(
          response.status >= 500
            ? "No se pudo consultar el historial. Intentá nuevamente."
            : (body?.message ?? "No se pudo completar la consulta."),
        );
      }
      return response.json();
    },
    [onUnauthorized],
  );

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    setSelected(null);
    setDetail(null);
    const query = new URLSearchParams({
      ...filters,
      page: String(page),
      pageSize: "10",
    });
    request("?" + query, controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return;
        if (!data.items.length && data.total > 0 && page > 1)
          setPage(Math.ceil(data.total / 10));
        else setResult(data);
      })
      .catch((failure) => {
        if (!controller.signal.aborted) setError(failure.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [filters, page, reload, request]);

  useEffect(() => {
    if (selected === null) return;
    const controller = new AbortController();
    setDetail(null);
    setDetailError("");
    setDetailLoading(true);
    request("/" + selected, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setDetail(data);
      })
      .catch((failure) => {
        if (!controller.signal.aborted) setDetailError(failure.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setDetailLoading(false);
      });
    detailHeading.current?.focus();
    return () => controller.abort();
  }, [selected, request]);

  function apply(event?: FormEvent) {
    event?.preventDefault();
    setPage(1);
    setFilters({ ...draft });
  }
  function clear() {
    setDraft(EMPTY);
    setFilters({ ...EMPTY });
    setPage(1);
  }
  function quick(days: number | "month") {
    const to = argentinaDay();
    const start = new Date(to + "T12:00:00Z");
    if (days === "month") start.setUTCDate(1);
    else start.setUTCDate(start.getUTCDate() - days + 1);
    const next = { ...draft, from: start.toISOString().slice(0, 10), to };
    setDraft(next);
    setFilters(next);
    setPage(1);
  }
  function field(key: keyof Filters, value: string) {
    setDraft((current) => ({ ...current, [key]: value }));
  }
  const totalPages = Math.max(1, Math.ceil(result.total / 10));
  const keys = Array.from(
    new Set([
      ...Object.keys(detail?.detail.before ?? {}),
      ...Object.keys(detail?.detail.after ?? {}),
    ]),
  );

  return (
    <section
      className="administration audit"
      aria-label="Historial de auditoría"
    >
      <p className="admin-description">
        Consultá quién hizo cada cambio y cuándo. Se muestran operaciones
        confirmadas desde la habilitación de la auditoría. Fechas y horas de
        Argentina (UTC−03:00).
      </p>
      <form className="audit-filters" onSubmit={apply}>
        <label className="audit-search">
          Buscar actividad
          <input
            type="search"
            value={draft.search}
            onChange={(e) => field("search", e.target.value)}
            maxLength={100}
            placeholder="Texto, dato o ID del registro"
          />
        </label>
        <label>
          Usuario que realizó la acción
          <input
            value={draft.user}
            onChange={(e) => field("user", e.target.value)}
            maxLength={50}
            placeholder="Nombre de acceso"
          />
        </label>
        <label>
          Desde
          <input
            type="date"
            min="2000-01-01"
            max="2100-12-31"
            value={draft.from}
            onChange={(e) => field("from", e.target.value)}
          />
        </label>
        <label>
          Hasta
          <input
            type="date"
            min={draft.from || "2000-01-01"}
            max="2100-12-31"
            value={draft.to}
            onChange={(e) => field("to", e.target.value)}
          />
        </label>
        <label>
          Módulo
          <select
            aria-label="Módulo"
            value={draft.module}
            onChange={(e) => field("module", e.target.value)}
          >
            <option value="">Todos los módulos</option>
            {Object.entries(MODULES).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Tipo de actividad
          <select
            aria-label="Tipo de actividad"
            value={draft.action}
            onChange={(e) => field("action", e.target.value)}
          >
            <option value="">Todas las actividades</option>
            {Object.entries(ACTIONS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <div className="admin-actions audit-filter-actions">
          <button className="admin-primary" type="submit">
            Buscar
          </button>
          <button type="button" onClick={clear}>
            Limpiar filtros
          </button>
        </div>
      </form>
      <div className="admin-actions audit-quick" aria-label="Períodos rápidos">
        <span>Período rápido:</span>
        <button onClick={() => quick(1)}>Hoy</button>
        <button onClick={() => quick(7)}>Últimos 7 días</button>
        <button onClick={() => quick("month")}>Este mes</button>
      </div>
      <div className="admin-list-heading">
        <h2>Actividad registrada</h2>
        <button
          onClick={() => setReload((value) => value + 1)}
          disabled={loading}
        >
          Actualizar
        </button>
      </div>
      <div role="status" aria-live="polite">
        {loading
          ? "Consultando historial…"
          : error
            ? ""
            : `${result.total} ${result.total === 1 ? "evento encontrado" : "eventos encontrados"}`}
      </div>
      {error && (
        <div role="alert" className="admin-error">
          <p>{error}</p>
          <button onClick={() => setReload((value) => value + 1)}>
            Reintentar
          </button>
        </div>
      )}
      {!loading && !error && (
        <>
          {result.items.length ? (
            <div
              className="audit-table-wrap"
              tabIndex={0}
              aria-label="Tabla de actividad, desplazamiento horizontal disponible"
            >
              <table className="audit-table">
                <caption className="audit-caption">
                  Eventos más recientes primero
                </caption>
                <thead>
                  <tr>
                    {[
                      "Fecha y hora",
                      "Usuario",
                      "Módulo",
                      "Actividad",
                      "Registro",
                      "Resultado",
                      "Detalle",
                    ].map((title) => (
                      <th key={title} scope="col">
                        {title}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {result.items.map((item) => (
                    <tr key={item.id}>
                      <td>
                        <time dateTime={item.occurredAt}>
                          {formatTime(item.occurredAt)}
                        </time>
                      </td>
                      <td>
                        {item.actorName}
                        <small>ID {item.actorId}</small>
                      </td>
                      <td>{MODULES[item.module] ?? item.module}</td>
                      <td>{ACTIONS[item.action] ?? item.action}</td>
                      <td>#{item.recordId}</td>
                      <td>
                        <span className="audit-result">Confirmado</span>
                      </td>
                      <td>
                        <button
                          id={`audit-event-${item.id}`}
                          aria-label={`Ver detalle del evento ${item.id}`}
                          aria-expanded={selected === item.id}
                          aria-controls="audit-detail"
                          onClick={() => setSelected(item.id)}
                        >
                          Ver detalle
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="workspace-notice">
              <h3>No hay eventos para esta consulta</h3>
              <p>
                Probá otras fechas o limpiá los filtros. No se reconstruye
                actividad anterior a la habilitación de este módulo.
              </p>
            </div>
          )}
          <div className="admin-pagination audit-pagination">
            <button
              disabled={page <= 1}
              onClick={() => setPage((value) => value - 1)}
            >
              Anterior
            </button>
            <span>
              Página {page} de {totalPages}
            </span>
            <button
              disabled={page >= totalPages}
              onClick={() => setPage((value) => value + 1)}
            >
              Siguiente
            </button>
          </div>
        </>
      )}
      {selected !== null && !loading && !error && (
        <Modal
          label={`Detalle del evento #${selected}`}
          onClose={() => setSelected(null)}
          wide
        >
          <section
            className="admin-editor audit-detail"
            id="audit-detail"
            aria-labelledby="audit-detail-heading"
          >
            <div className="admin-list-heading">
              <h2 id="audit-detail-heading" tabIndex={-1} ref={detailHeading}>
                Detalle del evento #{selected}
              </h2>
              <button
                onClick={() => {
                  setSelected(null);
                  document.getElementById(`audit-event-${selected}`)?.focus();
                }}
              >
                Cerrar detalle
              </button>
            </div>
            {detailLoading && <p role="status">Cargando detalle…</p>}
            {detailError && <p role="alert">{detailError}</p>}
            {detail && (
              <>
                <p>
                  {ACTIONS[detail.action]} · {detail.actorName} ·{" "}
                  {formatTime(detail.occurredAt)} · Registro #{detail.recordId}
                </p>
                {keys.length ? (
                  <div className="audit-table-wrap">
                    <table className="audit-table">
                      <thead>
                        <tr>
                          <th scope="col">Campo</th>
                          <th scope="col">Antes</th>
                          <th scope="col">Después</th>
                        </tr>
                      </thead>
                      <tbody>
                        {keys.map((key) => (
                          <tr key={key}>
                            <th scope="row">{FIELDS[key] ?? key}</th>
                            <td>{displayValue(detail.detail.before?.[key])}</td>
                            <td>{displayValue(detail.detail.after?.[key])}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p>
                    Se restableció la contraseña y se revocaron las sesiones. No
                    se almacenan contraseñas ni hashes en la auditoría.
                  </p>
                )}
              </>
            )}
          </section>
        </Modal>
      )}
    </section>
  );
}
