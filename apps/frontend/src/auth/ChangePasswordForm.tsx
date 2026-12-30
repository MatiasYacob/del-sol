// #==========# VENTANA DE CAMBIO PROPIO; LOS SECRETOS SOLO VIVEN EN EL FORMULARIO #==========#
import { useEffect, useId, useRef, useState } from "react";
import type { FormEvent } from "react";
import { Modal } from "../components/Modal";
import "./password.css";

export function ChangePasswordForm({
  csrfToken,
  username,
  onClose,
  onChanged,
  onUnauthorized,
}: {
  csrfToken: string;
  username: string;
  onClose: () => void;
  onChanged: () => void;
  onUnauthorized: () => void;
}) {
  const id = useId(),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [visible, setVisible] = useState(false);
  const mounted = useRef(true),
    locked = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (locked.current) return;
    const form = event.currentTarget,
      data = new FormData(form);
    const currentPassword = String(data.get("currentPassword") ?? ""),
      password = String(data.get("password") ?? ""),
      confirmation = String(data.get("confirmation") ?? "");
    setError("");
    if (!currentPassword || currentPassword.length > 256) {
      setError("Ingresá tu contraseña actual.");
      return;
    }
    if (password.length < 12 || password.length > 256) {
      setError("La nueva contraseña debe tener entre 12 y 256 caracteres.");
      return;
    }
    if (password !== confirmation) {
      setError("Las contraseñas nuevas no coinciden.");
      return;
    }
    if (currentPassword === password) {
      setError("La nueva contraseña debe ser distinta de la actual.");
      return;
    }
    locked.current = true;
    setBusy(true);
    try {
      const response = await fetch("/api/auth/password", {
        method: "POST",
        credentials: "include",
        cache: "no-store",
        headers: {
          "Content-Type": "application/json",
          "X-CSRF-Token": csrfToken,
        },
        body: JSON.stringify({ currentPassword, password, confirmation }),
      });
      if (!mounted.current) return;
      if (response.ok) {
        form.reset();
        onChanged();
        return;
      }
      if (response.status === 401) {
        onUnauthorized();
        return;
      }
      const body = await response.json().catch(() => null);
      if (mounted.current)
        setError(
          response.status === 429
            ? "Demasiados intentos. Esperá un minuto antes de volver a intentar."
            : response.status >= 500
              ? "No se pudo completar el cambio. Si ya se aplicó, tu sesión finalizará y podrás ingresar con la nueva contraseña."
              : typeof body?.message === "string"
                ? body.message
                : "No se pudo cambiar la contraseña. Intentá nuevamente.",
        );
    } catch {
      if (mounted.current)
        setError(
          "No se pudo confirmar el cambio por un problema de conexión. Puede haberse aplicado: si tu sesión finaliza, intentá ingresar con la nueva contraseña.",
        );
    } finally {
      locked.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  const type = visible ? "text" : "password";
  return (
    <Modal label="Cambiar mi contraseña" busy={busy} onClose={onClose}>
      <section className="password-change" aria-labelledby={`${id}-title`}>
        <h2 id={`${id}-title`}>Cambiar mi contraseña</h2>
        <p>
          Usuario: <strong>{username}</strong>
        </p>
        <p id={`${id}-notice`}>
          Al guardar se cerrarán todas tus sesiones, incluida esta. Después
          tendrás que ingresar con la nueva contraseña.
        </p>
        <form
          onSubmit={submit}
          className="password-change-form"
          aria-describedby={`${id}-notice`}
        >
          <fieldset disabled={busy}>
            <label htmlFor={`${id}-current`}>Contraseña actual</label>
            <input
              id={`${id}-current`}
              name="currentPassword"
              type={type}
              maxLength={256}
              autoComplete="current-password"
              required
              autoFocus
            />
            <label htmlFor={`${id}-new`}>Nueva contraseña</label>
            <input
              id={`${id}-new`}
              name="password"
              type={type}
              minLength={12}
              maxLength={256}
              autoComplete="new-password"
              aria-describedby={`${id}-length`}
              required
            />
            <small id={`${id}-length`}>
              Entre 12 y 256 caracteres. Debe ser distinta de la actual.
            </small>
            <label htmlFor={`${id}-confirmation`}>
              Confirmar nueva contraseña
            </label>
            <input
              id={`${id}-confirmation`}
              name="confirmation"
              type={type}
              minLength={12}
              maxLength={256}
              autoComplete="new-password"
              required
            />
            <label className="password-visibility">
              <input
                type="checkbox"
                checked={visible}
                onChange={(e) => setVisible(e.target.checked)}
              />
              Mostrar contraseñas
            </label>
          </fieldset>
          <input
            type="hidden"
            name="username"
            value={username}
            autoComplete="username"
          />
          {error && (
            <p className="login-error" role="alert">
              {error}
            </p>
          )}
          <div className="password-change-actions">
            <button type="submit" disabled={busy}>
              <strong>{busy ? "Guardando…" : "Guardar contraseña"}</strong>
            </button>
            <button type="button" disabled={busy} onClick={onClose}>
              <strong>Cancelar</strong>
            </button>
          </div>
        </form>
      </section>
    </Modal>
  );
}
