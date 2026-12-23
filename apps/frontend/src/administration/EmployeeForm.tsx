import { Modal } from "../components/Modal";
// #==========# ALTA Y EDICIÓN DE EMPLEADOS #==========#
import { useState } from "react";
import type { FormEvent } from "react";
import type { ApiRequest, Employee } from "./api";
import { EmployeeFields, readEmployee } from "./EmployeeFields";

export function EmployeeForm({
  employee,
  request,
  onSaved,
  onCancel,
}: {
  employee?: Employee;
  request: ApiRequest;
  onSaved: () => void;
  onCancel: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const body = readEmployee(new FormData(event.currentTarget));
    setBusy(true);
    setError("");
    try {
      await request(employee ? `/empleados/${employee.id}` : "/empleados", {
        method: employee ? "PATCH" : "POST",
        body: JSON.stringify(body),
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
      label={employee ? "Editar empleado" : "Nuevo empleado"}
      onClose={onCancel}
      busy={busy}
    >
      <section className="admin-editor" aria-labelledby="employee-form-title">
        <h2 id="employee-form-title">
          {employee ? "Editar empleado" : "Nuevo empleado"}
        </h2>
        <p className="field-hint">
          Estos datos pertenecen a la persona y se reflejan en todas sus cuentas
          vinculadas. Documento: entero positivo hasta 2147483647, según el
          modelo original.
        </p>
        <form onSubmit={submit}>
          <fieldset disabled={busy} className="admin-fieldset">
            <EmployeeFields prefix="employee" employee={employee} />
            {error && (
              <p className="login-error" role="alert">
                {error}
              </p>
            )}
            <div className="admin-actions">
              <button type="submit" className="admin-primary">
                {busy ? "Guardando…" : "Guardar empleado"}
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
