import { Modal } from "../components/Modal";
// #==========# ALTA Y EDICIÓN DE CUENTAS #==========#
import { useState } from "react";
import type { FormEvent } from "react";
import type { Account, ApiRequest, Role } from "./api";
import { EmployeeFields, readEmployee } from "./EmployeeFields";
import { EmployeePicker } from "./EmployeePicker";

export function AccountForm({
  account,
  roles,
  request,
  onSaved,
  onCancel,
}: {
  account?: Account;
  roles: Role[];
  request: ApiRequest;
  onSaved: (account: Account) => void;
  onCancel: () => void;
}) {
  const [mode, setMode] = useState<"new" | "existing" | "none">(
    account ? (account.employeeId ? "existing" : "none") : "new",
  );
  const [employeeId, setEmployeeId] = useState<number | null>(
    account?.employeeId ?? null,
  );
  const [roleId, setRoleId] = useState(String(account?.roleId ?? ""));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setError("");
    if (mode === "existing" && employeeId === null) {
      setError("Seleccioná un empleado.");
      return;
    }
    if (!account && data.get("password") !== data.get("confirmation")) {
      setError("Las contraseñas no coinciden.");
      return;
    }
    const body = {
      username: data.get("username"),
      roleId: Number(data.get("roleId")),
      ...(mode === "new"
        ? { employee: readEmployee(data) }
        : { employeeId: mode === "none" ? null : employeeId }),
      ...(!account
        ? {
            password: data.get("password"),
            confirmation: data.get("confirmation"),
          }
        : {}),
    };
    setBusy(true);
    try {
      onSaved(
        await request<Account>(
          account ? `/usuarios/${account.id}` : "/usuarios",
          { method: account ? "PATCH" : "POST", body: JSON.stringify(body) },
        ),
      );
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      label={account ? `Editar usuario ${account.username}` : "Nuevo usuario"}
      onClose={onCancel}
      busy={busy}
    >
      <section className="admin-editor" aria-labelledby="account-form-title">
        <h2 id="account-form-title">
          {account ? `Editar usuario ${account.username}` : "Nuevo usuario"}
        </h2>
        <form onSubmit={submit}>
          <fieldset disabled={busy} className="admin-fieldset">
            <div className="admin-form-grid">
              <label htmlFor="account-username">
                Usuario
                <input
                  id="account-username"
                  name="username"
                  required
                  maxLength={50}
                  defaultValue={account?.username}
                  autoComplete="off"
                />
              </label>
              <label htmlFor="account-role">
                Rol
                <select
                  aria-label="Rol"
                  id="account-role"
                  name="roleId"
                  required
                  value={roleId}
                  onChange={(event) => setRoleId(event.target.value)}
                >
                  <option value="" disabled>
                    Seleccioná un rol
                  </option>
                  {roles.map((role) => (
                    <option value={role.id} key={role.id}>
                      {role.description}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {!account && (
              <div className="admin-form-grid">
                <label htmlFor="account-password">
                  Contraseña nueva
                  <input
                    id="account-password"
                    name="password"
                    type="password"
                    required
                    minLength={12}
                    maxLength={256}
                    autoComplete="new-password"
                  />
                </label>
                <label htmlFor="account-confirmation">
                  Repetir contraseña
                  <input
                    id="account-confirmation"
                    name="confirmation"
                    type="password"
                    required
                    minLength={12}
                    maxLength={256}
                    autoComplete="new-password"
                  />
                </label>
              </div>
            )}
            {!account && (
              <p className="field-hint">
                Entre 12 y 256 caracteres. Nunca se guarda ni se muestra la
                contraseña original.
              </p>
            )}
            <label htmlFor="employee-mode">
              Datos del empleado
              <select
                aria-label="Datos del empleado"
                id="employee-mode"
                value={mode}
                onChange={(event) => setMode(event.target.value as typeof mode)}
              >
                {!account && (
                  <option value="new">
                    Crear empleado junto con la cuenta
                  </option>
                )}
                <option value="existing">Vincular empleado existente</option>
                {account && (
                  <option value="none">Sin empleado vinculado</option>
                )}
              </select>
            </label>
            {mode === "new" && <EmployeeFields prefix="account-employee" />}
            {mode === "existing" && (
              <EmployeePicker
                request={request}
                value={employeeId}
                onChange={setEmployeeId}
              />
            )}
            {account && (
              <p className="field-hint">
                Cambiar usuario, rol o vinculación cierra las sesiones de esa
                cuenta. Los datos personales se editan en la pestaña Empleados.
              </p>
            )}
            {error && (
              <p role="alert" className="login-error">
                {error}
              </p>
            )}
            <div className="admin-actions">
              <button className="admin-primary" type="submit">
                {busy ? "Guardando…" : "Guardar usuario"}
              </button>
              <button type="button" onClick={onCancel}>
                Cancelar
              </button>
            </div>
          </fieldset>
        </form>
      </section>
    </Modal>
  );
}
