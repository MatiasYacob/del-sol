import { Modal } from "../components/Modal";
// #==========# RESTABLECIMIENTO ADMINISTRATIVO #==========#
import { useState } from "react";
import type { FormEvent } from "react";
import type { Account, ApiRequest } from "./api";

export function PasswordForm({
  account,
  request,
  onSaved,
  onCancel,
}: {
  account: Account;
  request: ApiRequest;
  onSaved: () => void;
  onCancel: () => void;
}) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    if (data.get("password") !== data.get("confirmation")) {
      setError("Las contraseñas no coinciden.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await request(`/usuarios/${account.id}/password`, {
        method: "POST",
        body: JSON.stringify({
          password: data.get("password"),
          confirmation: data.get("confirmation"),
        }),
      });
      onSaved();
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      label={`Restablecer contraseña de ${account.username}`}
      onClose={onCancel}
      busy={busy}
    >
      <section className="admin-editor" aria-labelledby="password-form-title">
        <h2 id="password-form-title">
          Restablecer contraseña de {account.username}
        </h2>
        <p>
          Se cerrarán todas las sesiones de esta cuenta. Si es tu cuenta,
          deberás volver a ingresar.
        </p>
        <form onSubmit={submit}>
          <fieldset disabled={busy} className="admin-fieldset">
            <div className="admin-form-grid">
              <label htmlFor="reset-password">
                Contraseña nueva
                <input
                  id="reset-password"
                  name="password"
                  type="password"
                  minLength={12}
                  maxLength={256}
                  required
                  autoComplete="new-password"
                />
              </label>
              <label htmlFor="reset-confirmation">
                Repetir contraseña
                <input
                  id="reset-confirmation"
                  name="confirmation"
                  type="password"
                  minLength={12}
                  maxLength={256}
                  required
                  autoComplete="new-password"
                />
              </label>
            </div>
            {error && (
              <p role="alert" className="login-error">
                {error}
              </p>
            )}
            <div className="admin-actions">
              <button className="admin-primary" type="submit">
                {busy ? "Restableciendo…" : "Confirmar nueva contraseña"}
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
