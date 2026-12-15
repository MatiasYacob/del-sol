// #==========# BÚSQUEDA PAGINADA DE EMPLEADOS EXISTENTES #==========#
import { useEffect, useState } from "react";
import type { ApiRequest, Employee, PageResult } from "./api";

export function EmployeePicker({
  request,
  value,
  onChange,
}: {
  request: ApiRequest;
  value: number | null;
  onChange: (id: number | null) => void;
}) {
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<PageResult<Employee>>({
    items: [],
    total: 0,
    page: 1,
    pageSize: 10,
  });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    request<PageResult<Employee>>(
      `/empleados?search=${encodeURIComponent(search)}&page=${page}`,
      { signal: controller.signal },
    )
      .then(setResult)
      .catch((error) => {
        if (!controller.signal.aborted) setError(error.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [request, search, page]);
  return (
    <fieldset className="employee-picker">
      <legend>
        Empleado vinculado {value !== null ? `(ID ${value})` : "(seleccionar)"}
      </legend>
      <div className="admin-toolbar">
        <label>
          Buscar empleado
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            maxLength={100}
          />
        </label>
        <button
          type="button"
          onClick={() => {
            setSearch(query);
            setPage(1);
          }}
        >
          Buscar empleado
        </button>
      </div>
      {error && (
        <p role="alert" className="login-error">
          {error}
        </p>
      )}
      {loading ? (
        <p role="status">Buscando empleados…</p>
      ) : result.items.length ? (
        <ul className="employee-results">
          {result.items.map((employee) => (
            <li key={employee.id}>
              <label>
                <input
                  type="radio"
                  name="employeeSelection"
                  checked={value === employee.id}
                  onChange={() => onChange(employee.id)}
                />
                {employee.name} {employee.surname} · ID {employee.id}
                {employee.document ? ` · ${employee.document}` : ""}
              </label>
            </li>
          ))}
        </ul>
      ) : (
        <p>No hay empleados para esta búsqueda.</p>
      )}
      <div className="admin-pagination">
        <button
          type="button"
          disabled={page <= 1 || loading}
          onClick={() => setPage(page - 1)}
        >
          Anteriores
        </button>
        <span>
          Página {page} de {Math.max(1, Math.ceil(result.total / 10))}
        </span>
        <button
          type="button"
          disabled={page * 10 >= result.total || loading}
          onClick={() => setPage(page + 1)}
        >
          Siguientes
        </button>
      </div>
    </fieldset>
  );
}
