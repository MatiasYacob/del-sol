// #==========# LISTADOS Y ACCIONES DE USUARIOS Y EMPLEADOS #==========#
import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import type { Account, ApiRequest, Employee, PageResult, Role } from "./api";
import { AccountForm } from "./AccountForm";
import { EmployeeForm } from "./EmployeeForm";
import { PasswordForm } from "./PasswordForm";
import "./administration.css";

export function AdministrationPage({
  csrfToken,
  currentUserId,
  onUnauthorized,
}: {
  csrfToken: string;
  currentUserId: string;
  onUnauthorized: () => void;
}) {
  const [tab, setTab] = useState<"users" | "employees">("users");
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [active, setActive] = useState("all");
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<PageResult<Account | Employee>>({
    items: [],
    total: 0,
    page: 1,
    pageSize: 10,
  });
  const [roles, setRoles] = useState<Role[]>([]);
  const [reload, setReload] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [accountEditor, setAccountEditor] = useState<Account | "new" | null>(
    null,
  );
  const [employeeEditor, setEmployeeEditor] = useState<Employee | "new" | null>(
    null,
  );
  const [passwordEditor, setPasswordEditor] = useState<Account | null>(null);

  const request: ApiRequest = useCallback(
    async <T,>(path: string, options: RequestInit = {}): Promise<T> => {
      const headers = new Headers(options.headers);
      if (options.body) headers.set("Content-Type", "application/json");
      if (options.method && !["GET", "HEAD"].includes(options.method))
        headers.set("X-CSRF-Token", csrfToken);
      let response: Response;
      try {
        response = await fetch("/api" + path, {
          ...options,
          headers,
          credentials: "include",
        });
      } catch (error) {
        if ((error as Error).name === "AbortError") throw error;
        throw new Error("No se pudo conectar con el servidor.");
      }
      if (response.status === 401) {
        onUnauthorized();
        throw new Error("Tu sesión venció. Volvé a ingresar.");
      }
      if (!response.ok) {
        const data = await response.json().catch(() => null);
        throw new Error(
          response.status >= 500
            ? "El servidor no pudo completar la operación. Intentá nuevamente."
            : (data?.message ?? "No se pudo completar la operación."),
        );
      }
      return response.status === 204 ? (undefined as T) : response.json();
    },
    [csrfToken, onUnauthorized],
  );

  useEffect(() => {
    const controller = new AbortController();
    request<Role[]>("/roles", { signal: controller.signal })
      .then(setRoles)
      .catch((error) => {
        if (!controller.signal.aborted) setError(error.message);
      });
    return () => controller.abort();
  }, [request, reload]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    request<PageResult<Account | Employee>>(
      `/${tab === "users" ? "usuarios" : "empleados"}?search=${encodeURIComponent(search)}&page=${page}&active=${active}`,
      { signal: controller.signal },
    )
      .then((data) => {
        if (data.items.length === 0 && data.total > 0 && page > 1)
          setPage(Math.max(1, Math.ceil(data.total / 10)));
        else setResult(data);
      })
      .catch((error) => {
        if (!controller.signal.aborted) setError(error.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [request, tab, search, page, active, reload]);

  function closeEditors() {
    setAccountEditor(null);
    setEmployeeEditor(null);
    setPasswordEditor(null);
  }
  function saved(message: string) {
    closeEditors();
    setNotice(message);
    setReload((value) => value + 1);
  }
  function switchTab(value: typeof tab) {
    setTab(value);
    setPage(1);
    setQuery("");
    setSearch("");
    setActive("all");
    setNotice("");
    closeEditors();
  }
  function submitSearch(event: FormEvent) {
    event.preventDefault();
    setSearch(query);
    setPage(1);
  }
  async function changeStatus(account: Account) {
    if (
      !window.confirm(
        `${account.active ? "Desactivar" : "Activar"} a ${account.username}?${account.active ? " Se cerrarán sus sesiones." : ""}`,
      )
    )
      return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await request(`/usuarios/${account.id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ active: !account.active }),
      });
      if (String(account.id) === currentUserId && account.active)
        onUnauthorized();
      else
        saved(
          account.active
            ? "Usuario desactivado. Sus sesiones fueron cerradas."
            : "Usuario activado.",
        );
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      className="administration"
      aria-label="Administración de identidad"
    >
      <div className="admin-tabs" aria-label="Secciones de administración">
        <button
          type="button"
          aria-pressed={tab === "users"}
          onClick={() => switchTab("users")}
        >
          Usuarios
        </button>
        <button
          type="button"
          aria-pressed={tab === "employees"}
          onClick={() => switchTab("employees")}
        >
          Empleados
        </button>
      </div>
      <p className="admin-description">
        {tab === "users"
          ? "Cada cuenta tiene un único rol. La baja desactiva el acceso y conserva el historial."
          : "Los datos personales se mantienen separados de las cuentas, según el modelo original."}
      </p>
      {notice && (
        <p className="admin-notice" role="status">
          {notice}
        </p>
      )}
      {error && (
        <p className="login-error" role="alert">
          {error}{" "}
          <button type="button" onClick={() => setReload((value) => value + 1)}>
            Volver a cargar
          </button>
        </p>
      )}
      {accountEditor && (
        <AccountForm
          key={
            typeof accountEditor === "string" ? "new-user" : accountEditor.id
          }
          account={accountEditor === "new" ? undefined : accountEditor}
          roles={roles}
          request={request}
          onCancel={closeEditors}
          onSaved={(account) => {
            if (
              typeof accountEditor !== "string" &&
              String(account.id) === currentUserId &&
              (account.username !== accountEditor.username ||
                account.roleId !== accountEditor.roleId ||
                account.employeeId !== accountEditor.employeeId)
            )
              onUnauthorized();
            else
              saved(
                accountEditor === "new"
                  ? "Usuario y vinculación creados correctamente."
                  : "Usuario actualizado.",
              );
          }}
        />
      )}
      {employeeEditor && (
        <EmployeeForm
          key={
            typeof employeeEditor === "string"
              ? "new-employee"
              : employeeEditor.id
          }
          employee={employeeEditor === "new" ? undefined : employeeEditor}
          request={request}
          onCancel={closeEditors}
          onSaved={() => saved("Empleado guardado correctamente.")}
        />
      )}
      {passwordEditor && (
        <PasswordForm
          account={passwordEditor}
          request={request}
          onCancel={closeEditors}
          onSaved={() => {
            if (String(passwordEditor.id) === currentUserId) onUnauthorized();
            else
              saved(
                "Contraseña restablecida. Se cerraron las sesiones de la cuenta.",
              );
          }}
        />
      )}
      <div className="admin-list-heading">
        <h2>
          {tab === "users" ? "Cuentas de usuario" : "Personal registrado"}
        </h2>
        <button
          className="admin-primary"
          type="button"
          disabled={busy}
          onClick={() => {
            closeEditors();
            setNotice("");
            if (tab === "users") setAccountEditor("new");
            else setEmployeeEditor("new");
          }}
        >
          {tab === "users" ? "Nuevo usuario" : "Nuevo empleado"}
        </button>
      </div>
      <form onSubmit={submitSearch} className="admin-toolbar">
        <label htmlFor="identity-search">
          Buscar
          <input
            id="identity-search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={
              tab === "users"
                ? "Usuario, nombre o apellido"
                : "Nombre, apellido o documento"
            }
            maxLength={100}
          />
        </label>
        {tab === "users" && (
          <label htmlFor="identity-status">
            Estado
            <select
              id="identity-status"
              value={active}
              onChange={(event) => {
                setActive(event.target.value);
                setPage(1);
              }}
            >
              <option value="all">Todos</option>
              <option value="true">Activos</option>
              <option value="false">Inactivos</option>
            </select>
          </label>
        )}
        <button type="submit">Buscar</button>
      </form>
      {loading ? (
        <p role="status">Cargando registros…</p>
      ) : error ? null : result.items.length === 0 ? (
        <p className="admin-empty">
          No hay registros para los filtros seleccionados.
        </p>
      ) : (
        <div
          className="admin-table-scroll"
          role="region"
          aria-label={
            tab === "users" ? "Listado de usuarios" : "Listado de empleados"
          }
          tabIndex={0}
        >
          <table className="admin-table">
            <caption>
              {result.total}{" "}
              {tab === "users"
                ? "cuentas encontradas"
                : "empleados encontrados"}
            </caption>
            <thead>
              <tr>
                {tab === "users" ? (
                  <>
                    <th scope="col">Usuario</th>
                    <th scope="col">Empleado</th>
                    <th scope="col">Rol</th>
                    <th scope="col">Estado</th>
                  </>
                ) : (
                  <>
                    <th scope="col">Nombre</th>
                    <th scope="col">Apellido</th>
                    <th scope="col">Documento</th>
                    <th scope="col">Teléfono</th>
                  </>
                )}
                <th scope="col">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {result.items.map((item) =>
                tab === "users"
                  ? (() => {
                      const account = item as Account;
                      return (
                        <tr key={account.id}>
                          <th scope="row">
                            {account.username}
                            {String(account.id) === currentUserId && (
                              <span className="field-hint"> (tu cuenta)</span>
                            )}
                          </th>
                          <td>
                            {account.employeeId
                              ? `${account.name ?? ""} ${account.surname ?? ""}`.trim() ||
                                `Empleado ${account.employeeId}`
                              : "Sin vincular"}
                          </td>
                          <td>{account.role ?? "Sin rol"}</td>
                          <td>
                            <span
                              className={
                                account.active
                                  ? "account-active"
                                  : "account-inactive"
                              }
                            >
                              {account.active ? "Activo" : "Inactivo"}
                            </span>
                          </td>
                          <td>
                            <div className="admin-row-actions">
                              <button
                                type="button"
                                disabled={busy}
                                aria-label={`Editar usuario ${account.username}`}
                                onClick={() => {
                                  closeEditors();
                                  setAccountEditor(account);
                                }}
                              >
                                Editar
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                aria-label={`Restablecer contraseña de ${account.username}`}
                                onClick={() => {
                                  closeEditors();
                                  setPasswordEditor(account);
                                }}
                              >
                                Contraseña
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                aria-label={`${account.active ? "Desactivar" : "Activar"} usuario ${account.username}`}
                                onClick={() => changeStatus(account)}
                              >
                                {account.active ? "Desactivar" : "Activar"}
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })()
                  : (() => {
                      const employee = item as Employee;
                      return (
                        <tr key={employee.id}>
                          <th scope="row">{employee.name}</th>
                          <td>{employee.surname || "Sin completar"}</td>
                          <td>{employee.document ?? "—"}</td>
                          <td>{employee.phone || "—"}</td>
                          <td>
                            <button
                              type="button"
                              aria-label={`Editar empleado ${employee.name} ${employee.surname}`}
                              onClick={() => {
                                closeEditors();
                                setEmployeeEditor(employee);
                              }}
                            >
                              Editar
                            </button>
                          </td>
                        </tr>
                      );
                    })(),
              )}
            </tbody>
          </table>
        </div>
      )}
      {!loading && !error && (
        <div className="admin-pagination">
          <button
            type="button"
            disabled={page <= 1 || busy}
            onClick={() => setPage(page - 1)}
          >
            Anterior
          </button>
          <span>
            Página {page} de {Math.max(1, Math.ceil(result.total / 10))}
          </span>
          <button
            type="button"
            disabled={page * 10 >= result.total || busy}
            onClick={() => setPage(page + 1)}
          >
            Siguiente
          </button>
        </div>
      )}
    </section>
  );
}
