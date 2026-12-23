import { Modal } from "../components/Modal";
// #==========# ALTA Y EDICIÓN; LA BAJA CONSERVA TODOS LOS COMPROBANTES #==========#
import { useState } from "react";
import type { RequestApi } from "../products/api";
import type { Supplier } from "./api";
export function SupplierForm({
  request,
  supplier,
  onSaved,
  onCancel,
}: {
  request: RequestApi;
  supplier: Supplier | null;
  onSaved: (value: Supplier) => void;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState({
      name: supplier?.name ?? "",
      cuit: supplier?.cuit ?? "",
      address: supplier?.address ?? "",
      phone: supplier?.phone ?? "",
      email: supplier?.email ?? "",
      contact: supplier?.contact ?? "",
    }),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const value = await request<Supplier>(
        supplier ? `/proveedores/${supplier.id}` : "/proveedores",
        { method: supplier ? "PATCH" : "POST", body: JSON.stringify(draft) },
      );
      onSaved(value);
    } catch (f) {
      setError((f as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function status() {
    if (!supplier) return;
    setBusy(true);
    setError("");
    try {
      const value = await request<Supplier>(
        `/proveedores/${supplier.id}/status`,
        { method: "PATCH", body: JSON.stringify({ active: !supplier.active }) },
      );
      onSaved(value);
    } catch (f) {
      setError((f as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const content = (
    <section
      className="administration suppliers-panel"
      aria-label={supplier ? "Editar proveedor" : "Nuevo proveedor"}
    >
      <h2>{supplier ? "Editar proveedor" : "Nuevo proveedor"}</h2>
      <form onSubmit={(e) => void save(e)}>
        <fieldset disabled={busy} className="admin-fieldset">
          <div className="admin-form-grid">
            {(
              [
                ["name", "Razón social", true],
                ["cuit", "CUIT", false],
                ["address", "Dirección", true],
                ["phone", "Teléfono", false],
                ["email", "Correo", false],
                ["contact", "Contacto", false],
              ] as const
            ).map(([key, label, required]) => (
              <label key={key}>
                {label}
                <input
                  value={draft[key]}
                  required={required}
                  maxLength={key === "cuit" ? 19 : 50}
                  type={key === "email" ? "email" : "text"}
                  inputMode={key === "cuit" ? "numeric" : undefined}
                  onChange={(e) =>
                    setDraft((v) => ({ ...v, [key]: e.target.value }))
                  }
                />
              </label>
            ))}
          </div>
          <div className="admin-actions">
            <button type="submit" className="admin-primary">
              <strong>{busy ? "Guardando…" : "Guardar proveedor"}</strong>
            </button>
            <button type="button" onClick={onCancel}>
              Cancelar
            </button>
          </div>
          {supplier && (
            <div className="suppliers-status-action">
              <p>
                La baja conserva los datos y requiere deuda y saldo a favor en
                cero.
              </p>
              <button type="button" onClick={() => void status()}>
                <strong>
                  {supplier.active
                    ? "Dar de baja proveedor"
                    : "Reactivar proveedor"}
                </strong>
              </button>
            </div>
          )}
        </fieldset>
        {error && <p role="alert">{error}</p>}
      </form>
    </section>
  );
  return (
    <Modal
      label={supplier ? "Editar proveedor" : "Nuevo proveedor"}
      onClose={onCancel}
      busy={busy}
    >
      {content}
    </Modal>
  );
}
