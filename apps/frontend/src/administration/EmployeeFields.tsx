// #==========# CAMPOS ORIGINALES DE EMPLEADO #==========#
import type { Employee } from "./api";

export function EmployeeFields({
  prefix,
  employee,
}: {
  prefix: string;
  employee?: Employee;
}) {
  return (
    <div className="admin-form-grid">
      <label htmlFor={`${prefix}-name`}>
        Nombre
        <input
          id={`${prefix}-name`}
          name="name"
          required
          maxLength={50}
          defaultValue={employee?.name}
          autoComplete="given-name"
        />
      </label>
      <label htmlFor={`${prefix}-surname`}>
        Apellido
        <input
          id={`${prefix}-surname`}
          name="surname"
          required
          maxLength={50}
          defaultValue={employee?.surname}
          autoComplete="family-name"
        />
      </label>
      <label htmlFor={`${prefix}-document`}>
        Documento <span className="field-hint">(opcional)</span>
        <input
          id={`${prefix}-document`}
          name="document"
          type="number"
          min={1}
          max={2147483647}
          step={1}
          defaultValue={employee?.document ?? ""}
        />
      </label>
      <label htmlFor={`${prefix}-phone`}>
        Teléfono <span className="field-hint">(opcional)</span>
        <input
          id={`${prefix}-phone`}
          name="phone"
          type="tel"
          maxLength={50}
          defaultValue={employee?.phone ?? ""}
          autoComplete="tel"
        />
      </label>
    </div>
  );
}

export function readEmployee(data: FormData) {
  return {
    name: String(data.get("name") ?? ""),
    surname: String(data.get("surname") ?? ""),
    document: data.get("document") ? Number(data.get("document")) : null,
    phone: data.get("phone") ? String(data.get("phone")) : null,
  };
}
