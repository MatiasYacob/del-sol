// #==========# ASISTENTE GUIADO EN VENTANAS; SIN GUARDAR DATOS EN EL NAVEGADOR #==========#
import { useEffect, useRef, useState } from "react";
import { Modal } from "../components/Modal";
import { AssistantSearch } from "./AssistantSearch";
import { eventDate, price, type RequestApi } from "../products/api";
import type {
  AssistantView,
  AssistantResult,
  AssistantDetail,
  SearchBy,
} from "./types";
import "./assistant.css";
const base = "/asistente/conversaciones";
type Command = {
  action: string;
  version: number;
  requestId: string;
  value?: string;
  searchBy?: SearchBy;
  id?: number;
  page?: number;
};
const failure = (e: unknown) =>
  e instanceof Error ? e.message : "No se pudo completar la consulta.";
export function AssistantPage({ request }: { request: RequestApi }) {
  const [open, setOpen] = useState(true);
  return (
    <section>
      <h2>Asistente de consultas</h2>
      <p>
        Consultá precios, existencias y clientes con opciones guiadas. Los datos
        se muestran en modo de lectura.
      </p>
      <button onClick={() => setOpen(true)}>Abrir asistente</button>
      {open && (
        <AssistantDialog request={request} onClose={() => setOpen(false)} />
      )}
    </section>
  );
}
function Result({ result }: { result: AssistantResult }) {
  if (result.kind === "price" || result.kind === "stock")
    return (
      <section className="assistant-result">
        <h3>{result.product.name}</h3>
        <p>
          Código: <strong>{result.product.code}</strong> · Marca:{" "}
          {result.product.brand ?? "Sin marca"} ·{" "}
          {result.product.active ? "Activo" : "Dado de baja"}
        </p>
        {result.kind === "price" ? (
          <dl>
            <dt>Precio minorista</dt>
            <dd>
              <strong>{price(result.product.retailPrice)}</strong>
            </dd>
            <dt>Precio mayorista</dt>
            <dd>
              <strong>{price(result.product.wholesalePrice)}</strong>
            </dd>
          </dl>
        ) : (
          <div className="products-table-wrap">
            <table className="products-table">
              <caption>Existencias registradas por local</caption>
              <thead>
                <tr>
                  <th>Local</th>
                  <th>Stock</th>
                  <th>Mínimo</th>
                  <th>Nivel</th>
                </tr>
              </thead>
              <tbody>
                {result.stocks.map((s) => (
                  <tr key={s.local}>
                    <td>{s.local}</td>
                    <td>{s.stock}</td>
                    <td>{s.minimum}</td>
                    <td>
                      <strong
                        className={
                          s.level === "Agotado"
                            ? "stock-out"
                            : s.level === "Bajo mínimo"
                              ? "stock-low"
                              : "stock-ok"
                        }
                      >
                        {s.level}
                      </strong>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    );
  const c = result.client;
  return (
    <section className="assistant-result">
      <h3>{c.name}</h3>
      <p>
        CUIT: <strong>{c.cuit ?? "Sin CUIT"}</strong> · Zona: {c.zone} ·{" "}
        {c.active ? "Activo" : "Dado de baja"}
      </p>
      {result.kind === "information" ? (
        <dl>
          <dt>Dirección</dt>
          <dd>{c.address || "Sin dirección"}</dd>
          <dt>Teléfono</dt>
          <dd>{c.phone || "Sin teléfono"}</dd>
          <dt>Correo</dt>
          <dd>{c.email || "Sin correo"}</dd>
        </dl>
      ) : (
        <dl>
          <dt>Saldo en cuenta corriente</dt>
          <dd>
            <strong>{price(result.account.balance)}</strong>
          </dd>
          <dt>Saldo vencido</dt>
          <dd>
            <strong
              className={
                result.account.overdueBalance !== "0.00" ? "stock-out" : ""
              }
            >
              {price(result.account.overdueBalance)}
            </strong>
          </dd>
          <dt>Próximo saldo a vencer</dt>
          <dd>
            {result.account.nextDueAmount === null ? (
              "No hay saldo pendiente por vencer"
            ) : (
              <>
                {price(result.account.nextDueAmount)} · en{" "}
                {result.account.daysUntilNextDue} días
                {result.account.nextDueAt && (
                  <> · {eventDate(result.account.nextDueAt)}</>
                )}
              </>
            )}
          </dd>
          <dt>Aplicación de pagos</dt>
          <dd>FIFO: cada pago cancela primero la deuda más antigua.</dd>
        </dl>
      )}
    </section>
  );
}
function AssistantDialog({
  request,
  onClose,
}: {
  request: RequestApi;
  onClose: () => void;
}) {
  const [view, setView] = useState<AssistantView | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [value, setValue] = useState(""),
    [searchBy, setSearchBy] = useState<SearchBy>("cuit"),
    [detail, setDetail] = useState(false);
  const creation = useRef(crypto.randomUUID()),
    opening = useRef<Promise<AssistantView> | null>(null),
    currentId = useRef<string | null>(null),
    pending = useRef<Command | null>(null),
    mounted = useRef(true),
    locked = useRef(false);
  const dispose = (id: string) => {
    void request(`${base}/${id}`, { method: "DELETE", keepalive: true }).catch(
      () => {},
    );
  };
  useEffect(() => {
    mounted.current = true;
    setBusy(true);
    // Conservar el identificador incluso si se cierra antes de recibir la respuesta.
    // El inicio idempotente también cubre el montaje doble de React en desarrollo.
    opening.current ??= request<AssistantView>(base, {
      method: "POST",
      body: JSON.stringify({ requestId: creation.current }),
    });
    void opening.current
      .then((v) => {
        if (mounted.current) {
          currentId.current = v.id;
          setView(v);
          setError("");
        } else dispose(v.id);
      })
      .catch((e) => {
        if (mounted.current) setError(failure(e));
      })
      .finally(() => {
        if (mounted.current) setBusy(false);
      });
    return () => {
      mounted.current = false;
      if (currentId.current) dispose(currentId.current);
    };
  }, [request]);
  async function send(
    action: string,
    extra: Partial<Command> = {},
    retry = false,
  ) {
    if (!view || locked.current) return;
    const command = retry
      ? pending.current
      : {
          action,
          version: view.version,
          requestId: crypto.randomUUID(),
          ...extra,
        };
    if (!command) return;
    pending.current = command;
    locked.current = true;
    setBusy(true);
    setError("");
    try {
      const v = await request<AssistantView>(`${base}/${view.id}/acciones`, {
        method: "POST",
        body: JSON.stringify(command),
      });
      if (mounted.current) {
        setView(v);
        setValue("");
        pending.current = null;
      }
    } catch (e) {
      if (mounted.current) setError(failure(e));
    } finally {
      locked.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  const button = (action: string, label: string) => (
    <button disabled={busy} onClick={() => void send(action)}>
      <strong>{label}</strong>
    </button>
  );
  return (
    <Modal label="Asistente de consultas" wide busy={busy} onClose={onClose}>
      <div className="assistant">
        <p className="assistant-message" aria-live="polite">
          {view?.message ??
            (busy
              ? "Abriendo el asistente…"
              : "No se pudo abrir la conversación. Cerrá esta ventana e intentá de nuevo.")}
        </p>
        {error && (
          <div role="alert">
            <p>{error}</p>
            {pending.current && (
              <button disabled={busy} onClick={() => void send("", {}, true)}>
                Reintentar consulta
              </button>
            )}
            <p>
              También podés cerrar la ventana y abrir una nueva conversación.
            </p>
          </div>
        )}
        {view && (
          <>
            <div className="assistant-options">
              {view.step === "menu" && (
                <>
                  {button("products", "Productos")}
                  {button("clients", "Clientes")}
                </>
              )}
              {view.step === "products" && (
                <>
                  {button("price", "Consultar precios")}
                  {button("stock", "Consultar stock")}
                </>
              )}
              {view.step === "clients" && (
                <>
                  {button("information", "Información del cliente")}
                  {button("account", "Cuenta corriente")}
                </>
              )}
            </div>
            {(view.step === "await-product" ||
              view.step === "await-client") && (
              <AssistantSearch
                request={request}
                view={view}
                busy={busy}
                value={value}
                setValue={setValue}
                searchBy={searchBy}
                setSearchBy={setSearchBy}
                onSearch={() =>
                  void send("search", {
                    value,
                    ...(view.step === "await-client" ? { searchBy } : {}),
                  })
                }
                onChoose={(item) => {
                  void (view.step === "await-product"
                    ? send("search", { value: item.code! })
                    : send("select", { id: item.id, value, searchBy }));
                }}
              />
            )}
            {view.choices && (
              <section>
                <p>{view.choices.total} coincidencias</p>
                <div className="assistant-choices">
                  {view.choices.items.map((c) => (
                    <button
                      key={c.id}
                      disabled={busy}
                      onClick={() => void send("select", { id: c.id })}
                    >
                      <strong>{c.name}</strong>
                      <span>
                        CUIT: {c.cuit ?? "Sin CUIT"} · {c.zone} ·{" "}
                        {c.active ? "Activo" : "Dado de baja"}
                      </span>
                    </button>
                  ))}
                </div>
                <div className="admin-pagination">
                  <button
                    disabled={busy || view.choices.page <= 1}
                    onClick={() =>
                      void send("page", { page: view.choices!.page - 1 })
                    }
                  >
                    Anteriores
                  </button>
                  <span>
                    Página {view.choices.page} de{" "}
                    {Math.max(
                      1,
                      Math.ceil(view.choices.total / view.choices.pageSize),
                    )}
                  </span>
                  <button
                    disabled={
                      busy ||
                      view.choices.page * view.choices.pageSize >=
                        view.choices.total
                    }
                    onClick={() =>
                      void send("page", { page: view.choices!.page + 1 })
                    }
                  >
                    Siguientes
                  </button>
                </div>
              </section>
            )}
            {view.result && (
              <>
                <Result result={view.result} />
                <p>
                  Consultado: {eventDate(view.asOf)}. Los datos pueden cambiar
                  con nuevas operaciones.
                </p>
                <button disabled={busy} onClick={() => setDetail(true)}>
                  <strong>
                    {view.kind === "account"
                      ? "Ver movimientos"
                      : "Información ampliada"}
                  </strong>
                </button>
              </>
            )}
            <div className="admin-actions">
              {view.step !== "menu" && view.step !== "ended" && (
                <>
                  {button("back", "Volver")}
                  {button(
                    view.step === "result" ? "again" : "menu",
                    view.step === "result" ? "Otra consulta" : "Menú principal",
                  )}
                </>
              )}
              {view.step !== "ended" ? (
                button("exit", "Salir del asistente")
              ) : (
                <button onClick={onClose}>Cerrar</button>
              )}
            </div>
            {detail && (
              <Detail
                request={request}
                view={view}
                onClose={() => setDetail(false)}
              />
            )}
          </>
        )}
      </div>
    </Modal>
  );
}
function Detail({
  request,
  view,
  onClose,
}: {
  request: RequestApi;
  view: AssistantView;
  onClose: () => void;
}) {
  const [data, setData] = useState<AssistantDetail | null>(null),
    [page, setPage] = useState(1),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(true);
  useEffect(() => {
    const abort = new AbortController();
    setBusy(true);
    setError("");
    setData(null);
    void request<AssistantDetail>(
      `${base}/${view.id}/detalle?version=${view.version}&page=${page}`,
      { signal: abort.signal },
    )
      .then(setData)
      .catch((e) => {
        if (!abort.signal.aborted) setError(failure(e));
      })
      .finally(() => {
        if (!abort.signal.aborted) setBusy(false);
      });
    return () => abort.abort();
  }, [request, view.id, view.version, page]);
  return (
    <Modal label="Detalle de consulta" wide onClose={onClose}>
      <p>Solo lectura. Consultar no modifica movimientos ni saldos.</p>
      {busy && <p role="status">Consultando…</p>}
      {error && <p role="alert">{error}</p>}
      {data && (
        <>
          <Result result={data.result} />
          <p>Consultado: {eventDate(data.asOf)}</p>
          {data.movements && (
            <>
              <div className="products-table-wrap">
                <table className="products-table">
                  <caption>Movimientos de cuenta corriente</caption>
                  <thead>
                    <tr>
                      <th>Fecha</th>
                      <th>Actividad</th>
                      <th>Importe</th>
                      <th>Estado</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.movements.items.map((m) => (
                      <tr key={m.id}>
                        <td>{eventDate(m.occurredAt)}</td>
                        <td>{m.action.replaceAll("_", " ")}</td>
                        <td>{m.amount === null ? "—" : price(m.amount)}</td>
                        <td>
                          {m.cancelled
                            ? "Anulado"
                            : m.corrected
                              ? "Modificado"
                              : "Registrado"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {!data.movements.total && (
                  <p>No hay movimientos registrados.</p>
                )}
              </div>
              <div className="admin-pagination">
                <button disabled={page <= 1} onClick={() => setPage(page - 1)}>
                  Anteriores
                </button>
                <span>
                  Página {page} de{" "}
                  {Math.max(
                    1,
                    Math.ceil(data.movements.total / data.movements.pageSize),
                  )}
                </span>
                <button
                  disabled={
                    page * data.movements.pageSize >= data.movements.total
                  }
                  onClick={() => setPage(page + 1)}
                >
                  Siguientes
                </button>
              </div>
            </>
          )}
        </>
      )}
      <button onClick={onClose}>Cerrar detalle</button>
    </Modal>
  );
}
