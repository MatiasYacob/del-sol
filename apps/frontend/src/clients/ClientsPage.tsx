import { Modal } from "../components/Modal";
// #==========# CLIENTES, ZONAS Y ACCESO A LA CUENTA CORRIENTE #==========#
import { Fragment, useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { money, useClientsApi } from "./api";
import type { Client, Page, Zone } from "./api";
import { ClientForm, ZoneForm } from "./ClientForms";
import { ZonePicker } from "./ZonePicker";
import { ClientAccount } from "./ClientAccount";
import "../administration/administration.css";
import "../products/products.css";
import "./clients.css";
type Tab = "clients" | "zones" | "subzones";
type Editor =
  | { kind: "client"; value: Client | null }
  | { kind: "zone" | "subzone"; value: Zone | null };
const EMPTY = { search: "", active: "true", zone: "", zoneId: "", debt: "all" };
const TABS: [Tab, string][] = [
  ["clients", "Clientes"],
  ["zones", "Zonas"],
  ["subzones", "Subzonas"],
];
export function ClientsPage({
  csrfToken,
  roles,
  onUnauthorized,
}: {
  csrfToken: string;
  roles: string[];
  onUnauthorized: () => void;
}) {
  const request = useClientsApi(csrfToken, onUnauthorized);
  const [tab, setTab] = useState<Tab>("clients"),
    [loadedTab, setLoadedTab] = useState<Tab | null>(null);
  const [draft, setDraft] = useState(EMPTY),
    [filters, setFilters] = useState(EMPTY);
  const [expanded, setExpanded] = useState<number | null>(null);
  const [zoneFilter, setZoneFilter] = useState<Zone | null>(null);
  const [page, setPage] = useState(1),
    [reload, setReload] = useState(0);
  const [result, setResult] = useState<Page<Client | Zone>>({
    items: [],
    total: 0,
    page: 1,
    pageSize: 10,
  });
  const [editor, setEditor] = useState<Editor | null>(null),
    [selected, setSelected] = useState<number | null>(null);
  const [loading, setLoading] = useState(true),
    [mutating, setMutating] = useState(false),
    [financeBusy, setFinanceBusy] = useState(false);
  const [error, setError] = useState(""),
    [editorError, setEditorError] = useState(""),
    [notice, setNotice] = useState("");
  const heading = useRef<HTMLHeadingElement>(null),
    opener = useRef<HTMLButtonElement | null>(null);
  const busy = mutating || financeBusy;
  const canOpen = roles.some((role) =>
    ["administrador_sistema", "administrativo_general"].includes(role),
  );
  useEffect(() => {
    const abort = new AbortController();
    setLoading(true);
    setError("");
    const common = {
      search: filters.search,
      page: String(page),
      pageSize: "10",
    };
    const q =
      tab === "clients"
        ? {
            ...common,
            active: filters.active,
            zone: filters.zone,
            debt: filters.debt,
          }
        : tab === "subzones"
          ? { ...common, zoneId: filters.zoneId }
          : common;
    request<Page<Client | Zone>>(
      (tab === "clients"
        ? "/clientes"
        : tab === "zones"
          ? "/zonas"
          : "/subzonas") +
        "?" +
        new URLSearchParams(q),
      { signal: abort.signal },
    )
      .then((data) => {
        if (abort.signal.aborted) return;
        if (!data.items.length && data.total > 0 && page > 1)
          setPage(Math.ceil(data.total / 10));
        else {
          setResult(data);
          setLoadedTab(tab);
        }
      })
      .catch((failure) => {
        if (!abort.signal.aborted) setError(failure.message);
      })
      .finally(() => {
        if (!abort.signal.aborted) setLoading(false);
      });
    return () => abort.abort();
  }, [request, tab, page, filters, reload]);
  useEffect(() => {
    if (editor) heading.current?.focus();
  }, [editor]);
  function open(value: Editor, button: HTMLButtonElement) {
    setEditorError("");
    setEditor(value);
    setSelected(null);
    opener.current = button;
    setError("");
    setNotice("");
  }
  function closeEditor() {
    setEditorError("");
    setEditor(null);
    opener.current?.focus();
  }
  function changeTab(value: Tab) {
    setExpanded(null);
    setEditor(null);
    setSelected(null);
    setTab(value);
    setLoading(true);
    setPage(1);
    setDraft(EMPTY);
    setFilters({ ...EMPTY });
    setZoneFilter(null);
    setNotice("");
  }
  function apply(event: FormEvent) {
    event.preventDefault();
    setEditor(null);
    setSelected(null);
    setPage(1);
    setFilters({ ...draft, zoneId: zoneFilter ? String(zoneFilter.id) : "" });
  }
  async function save(
    path: string,
    method: string,
    body: unknown,
    message: string,
  ) {
    setMutating(true);
    setEditorError("");
    setNotice("");
    try {
      await request(path, { method, body: JSON.stringify(body) });
      setNotice(message);
      closeEditor();
      setSelected(null);
      setReload((v) => v + 1);
    } catch (failure) {
      setEditorError((failure as Error).message);
      throw failure;
    } finally {
      setMutating(false);
    }
  }
  const editorContent = editor ? (
    <section className="admin-editor" aria-labelledby="client-editor-heading">
      <h2 ref={heading} tabIndex={-1} id="client-editor-heading">
        {editor.kind === "client"
          ? editor.value
            ? "Editar cliente"
            : "Nuevo cliente"
          : editor.kind === "zone"
            ? editor.value
              ? "Editar zona"
              : "Nueva zona"
            : editor.value
              ? "Editar subzona"
              : "Nueva subzona"}
      </h2>
      {editorError && <p role="alert">{editorError}</p>}
      {editor.kind === "client" ? (
        <ClientForm
          key={editor.value?.id ?? "new"}
          client={editor.value}
          changeStatus={() => {
            const client = editor.value;
            if (
              client &&
              window.confirm(
                `${client.active ? "Dar de baja" : "Reactivar"} a ${client.name}?${client.active ? " Se comprobará que su deuda esté en cero." : ""}`,
              )
            )
              void save(
                `/clientes/${client.id}/status`,
                "PATCH",
                { active: !client.active },
                client.active ? "Cliente dado de baja." : "Cliente reactivado.",
              ).catch(() => {});
          }}
          request={request}
          busy={busy}
          cancel={closeEditor}
          save={(body) =>
            save(
              "/clientes" + (editor.value ? "/" + editor.value.id : ""),
              editor.value ? "PATCH" : "POST",
              body,
              "Cliente guardado correctamente.",
            )
          }
        />
      ) : (
        <ZoneForm
          key={`${editor.kind}-${editor.value?.id ?? "new"}`}
          zone={editor.value}
          subzone={editor.kind === "subzone"}
          request={request}
          busy={busy}
          cancel={closeEditor}
          save={(body) =>
            save(
              (editor.kind === "zone" ? "/zonas" : "/subzonas") +
                (editor.value ? "/" + editor.value.id : ""),
              editor.value ? "PATCH" : "POST",
              body,
              "Zona o subzona guardada correctamente.",
            )
          }
        />
      )}
    </section>
  ) : null;
  const isLoading = loading || (loadedTab !== tab && !error);
  return (
    <section
      className="administration clients"
      aria-label="Gestión de clientes"
    >
      <div className="admin-tabs" aria-label="Secciones de clientes">
        {TABS.map(([id, label]) => (
          <button
            key={id}
            aria-pressed={tab === id}
            disabled={busy}
            onClick={() => changeTab(id)}
          >
            {label}
          </button>
        ))}
      </div>
      <p className="admin-description">
        Datos de contacto, zonas y cuentas corrientes. Los pagos y el saldo
        inicial quedan registrados con el usuario que los realiza.
      </p>
      <div className="admin-list-heading">
        <h2>{TABS.find(([key]) => key === tab)?.[1]}</h2>
        <div className="admin-actions">
          <button
            className="admin-primary"
            disabled={busy}
            onClick={(e) =>
              open(
                tab === "clients"
                  ? { kind: "client", value: null }
                  : { kind: tab === "zones" ? "zone" : "subzone", value: null },
                e.currentTarget,
              )
            }
          >
            {tab === "clients"
              ? "Nuevo cliente"
              : tab === "zones"
                ? "Nueva zona"
                : "Nueva subzona"}
          </button>
          <button
            disabled={busy || isLoading}
            onClick={() => setReload((v) => v + 1)}
          >
            Actualizar listado
          </button>
        </div>
      </div>
      <form className="clients-filters" onSubmit={apply}>
        <label>
          {tab === "clients"
            ? "Buscar cliente, CUIT o contacto"
            : tab === "zones"
              ? "Buscar zonas"
              : "Buscar subzonas"}
          <input
            value={draft.search}
            maxLength={tab === "clients" ? 100 : 50}
            onChange={(e) =>
              setDraft((v) => ({ ...v, search: e.target.value }))
            }
          />
        </label>
        {tab === "clients" && (
          <>
            <label>
              Zona (nombre)
              <input
                value={draft.zone}
                maxLength={50}
                onChange={(e) =>
                  setDraft((v) => ({ ...v, zone: e.target.value }))
                }
              />
            </label>
            <label>
              Estado del cliente
              <select
                aria-label="Estado del cliente"
                value={draft.active}
                onChange={(e) =>
                  setDraft((v) => ({ ...v, active: e.target.value }))
                }
              >
                <option value="true">Activos</option>
                <option value="false">Dados de baja</option>
                <option value="all">Todos</option>
              </select>
            </label>
            <label>
              Cuenta corriente
              <select
                aria-label="Filtro de deuda"
                value={draft.debt}
                onChange={(e) =>
                  setDraft((v) => ({ ...v, debt: e.target.value }))
                }
              >
                <option value="all">Todas</option>
                <option value="pending">Con deuda</option>
                <option value="overdue">Con saldo vencido</option>
                <option value="clear">Sin deuda</option>
              </select>
            </label>
          </>
        )}
        {tab === "subzones" && (
          <ZonePicker
            request={request}
            value={zoneFilter}
            onChange={setZoneFilter}
            busy={busy}
            required={false}
          />
        )}
        <div className="admin-actions">
          <button className="admin-primary" disabled={busy} type="submit">
            Buscar
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setDraft(EMPTY);
              setFilters({ ...EMPTY });
              setZoneFilter(null);
              setPage(1);
              setEditor(null);
              setSelected(null);
            }}
          >
            Limpiar filtros
          </button>
        </div>
      </form>
      {notice && <p role="status">{notice}</p>}
      {error && (
        <div role="alert">
          <p>{error}</p>
          {!editor && (
            <button onClick={() => setReload((v) => v + 1)}>
              Reintentar consulta
            </button>
          )}
        </div>
      )}
      {editor && (
        <Modal
          label={
            editor.kind === "client"
              ? editor.value
                ? "Editar cliente"
                : "Nuevo cliente"
              : editor.kind === "zone"
                ? editor.value
                  ? "Editar zona"
                  : "Nueva zona"
                : editor.value
                  ? "Editar subzona"
                  : "Nueva subzona"
          }
          onClose={closeEditor}
          busy={busy}
        >
          {editorContent}
        </Modal>
      )}
      {selected !== null && (
        <Modal
          label="Cuenta corriente del cliente"
          wide
          busy={busy}
          onClose={() => setSelected(null)}
        >
          <ClientAccount
            key={selected}
            id={selected}
            request={request}
            canOpen={canOpen}
            reload={reload}
            onChange={() => setReload((v) => v + 1)}
            onBusyChange={setFinanceBusy}
            close={() => {
              setSelected(null);
              opener.current?.focus();
            }}
          />
        </Modal>
      )}
      {isLoading && <p role="status">Cargando clientes o zonas…</p>}
      {!isLoading && !error && (
        <>
          <p role="status">{result.total} registros encontrados</p>
          {!result.items.length ? (
            <div className="workspace-notice">
              <h3>No hay registros para esta consulta</h3>
              <p>
                {tab === "clients"
                  ? "Creá primero una zona y luego el cliente, o probá otros filtros."
                  : "Podés registrar una zona o subzona desde el botón superior."}
              </p>
            </div>
          ) : (
            <div
              className="products-table-wrap"
              tabIndex={0}
              aria-label="Listado de clientes o zonas con desplazamiento horizontal"
            >
              <table className="products-table">
                <thead>
                  <tr>
                    {(tab === "clients"
                      ? [
                          "Cliente",
                          "Zona",
                          "Saldo en cuenta corriente",
                          "Saldo vencido",
                          "Acciones",
                        ]
                      : tab === "zones"
                        ? ["ID", "Zona", "Acciones"]
                        : ["ID", "Subzona", "Zona", "Acciones"]
                    ).map((label) => (
                      <th key={label} scope="col">
                        {label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {tab === "clients"
                    ? (result.items as Client[]).map((row) => (
                        <Fragment key={row.id}>
                          <tr>
                            <th scope="row" className="client-list-name">
                              <strong>{row.name}</strong>
                              {!row.active && <small>Dado de baja</small>}
                            </th>
                            <td>{row.zone}</td>
                            <td className="product-price client-list-balance">
                              <strong>{money(row.balance)}</strong>
                            </td>
                            <td>
                              {row.overdue ? (
                                <strong
                                  className="client-overdue"
                                  title="Parte pendiente de la deuda original con más de 30 días; los pagos cancelan primero lo más antiguo"
                                >
                                  {money(row.overdueBalance)}
                                </strong>
                              ) : (
                                <span className="client-not-overdue">
                                  {row.balance === "0.00"
                                    ? "Sin deuda"
                                    : row.oldestDebtAt
                                      ? "No"
                                      : "Sin fecha registrada"}
                                </span>
                              )}
                              {row.daysUntilNextDue !== null && (
                                <small className="client-next-due">
                                  {row.daysUntilNextDue === 0
                                    ? `Próximo vencimiento: ${money(row.nextDueAmount)} · hoy`
                                    : `Próximo vencimiento: ${money(row.nextDueAmount)} · en ${row.daysUntilNextDue} ${row.daysUntilNextDue === 1 ? "día" : "días"}`}
                                </small>
                              )}
                            </td>
                            <td>
                              <div className="admin-row-actions">
                                <button
                                  disabled={busy}
                                  aria-label={`Cuenta de ${row.name}`}
                                  onClick={(e) => {
                                    opener.current = e.currentTarget;
                                    setSelected(row.id);
                                    setEditor(null);
                                    setError("");
                                    setNotice("");
                                  }}
                                >
                                  <strong>Cuenta corriente</strong>
                                </button>
                                <button
                                  disabled={busy}
                                  aria-label={`Editar cliente ${row.name}`}
                                  onClick={(e) =>
                                    open(
                                      { kind: "client", value: row },
                                      e.currentTarget,
                                    )
                                  }
                                >
                                  <strong>Editar</strong>
                                </button>
                                <button
                                  type="button"
                                  aria-expanded={expanded === row.id}
                                  aria-controls={`client-details-${row.id}`}
                                  onClick={() =>
                                    setExpanded(
                                      expanded === row.id ? null : row.id,
                                    )
                                  }
                                >
                                  <strong>Información ampliada</strong>
                                </button>
                              </div>
                            </td>
                          </tr>
                          {expanded === row.id && (
                            <Modal
                              label={`Información ampliada de ${row.name}`}
                              onClose={() => setExpanded(null)}
                            >
                              <section
                                id={`client-details-${row.id}`}
                                aria-label={`Información ampliada de ${row.name}`}
                              >
                                <h3>Información ampliada de {row.name}</h3>
                                <dl className="client-expanded-details">
                                  <div>
                                    <dt>CUIT</dt>
                                    <dd>{row.cuit ?? "Sin dato"}</dd>
                                  </div>
                                  <div>
                                    <dt>Dirección</dt>
                                    <dd>{row.address}</dd>
                                  </div>
                                  <div>
                                    <dt>Teléfono</dt>
                                    <dd>{row.phone}</dd>
                                  </div>
                                  <div>
                                    <dt>Correo electrónico</dt>
                                    <dd>{row.email}</dd>
                                  </div>
                                  <div>
                                    <dt>Estado</dt>
                                    <dd>
                                      {row.active ? "Activo" : "Dado de baja"}
                                    </dd>
                                  </div>
                                </dl>
                              </section>
                            </Modal>
                          )}
                        </Fragment>
                      ))
                    : (result.items as Zone[]).map((row) => (
                        <tr key={row.id}>
                          <td>{row.id}</td>
                          <th scope="row">{row.description}</th>
                          {tab === "subzones" && <td>{row.zone}</td>}
                          <td>
                            <button
                              disabled={busy}
                              aria-label={`Editar ${tab === "zones" ? "zona" : "subzona"} ${row.description}`}
                              onClick={(e) =>
                                open(
                                  {
                                    kind: tab === "zones" ? "zone" : "subzone",
                                    value: row,
                                  },
                                  e.currentTarget,
                                )
                              }
                            >
                              Editar
                            </button>
                          </td>
                        </tr>
                      ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="admin-pagination client-form-actions">
            <button
              disabled={busy || page <= 1}
              onClick={() => {
                setEditor(null);
                setSelected(null);
                setPage((v) => v - 1);
              }}
            >
              Anterior
            </button>
            <span>
              Página {page} de {Math.max(1, Math.ceil(result.total / 10))}
            </span>
            <button
              disabled={busy || page * 10 >= result.total}
              onClick={() => {
                setEditor(null);
                setSelected(null);
                setPage((v) => v + 1);
              }}
            >
              Siguiente
            </button>
          </div>
        </>
      )}
    </section>
  );
}
