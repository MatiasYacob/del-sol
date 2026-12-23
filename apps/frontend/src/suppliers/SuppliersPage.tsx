import { Modal } from "../components/Modal";
// #==========# PROVEEDORES: LISTADO, CONTACTOS Y CUENTA CORRIENTE #==========#
import { useEffect, useState } from "react";
import { price, useProductsApi } from "../products/api";
import type { Page } from "../products/api";
import type { Supplier } from "./api";
import { SupplierForm } from "./SupplierForm";
import { SupplierAccount } from "./SupplierAccount";
import "../administration/administration.css";
import "../products/products.css";
import "../clients/clients.css";
import "../sales/sales.css";
import "./suppliers.css";
export function SuppliersPage({
  csrfToken,
  onUnauthorized,
}: {
  csrfToken: string;
  onUnauthorized: () => void;
}) {
  const request = useProductsApi(csrfToken, onUnauthorized);
  const [draft, setDraft] = useState({
      search: "",
      active: "true",
      debt: "all",
    }),
    [filters, setFilters] = useState(draft),
    [page, setPage] = useState(1),
    [reload, setReload] = useState(0),
    [rows, setRows] = useState<Page<Supplier>>({
      items: [],
      total: 0,
      page: 1,
      pageSize: 10,
    }),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [form, setForm] = useState<{ supplier: Supplier | null } | null>(null),
    [info, setInfo] = useState<Supplier | null>(null),
    [accountId, setAccountId] = useState<number | null>(null);
  useEffect(() => {
    const abort = new AbortController();
    setLoading(true);
    setError("");
    request<Page<Supplier>>(
      `/proveedores?${new URLSearchParams({ ...filters, page: String(page), pageSize: "10" })}`,
      { signal: abort.signal },
    )
      .then((data) => {
        if (!abort.signal.aborted) setRows(data);
      })
      .catch((f) => {
        if (!abort.signal.aborted) setError(f.message);
      })
      .finally(() => {
        if (!abort.signal.aborted) setLoading(false);
      });
    return () => abort.abort();
  }, [request, filters, page, reload]);
  return (
    <section
      className="administration suppliers"
      aria-label="Gestión de proveedores"
    >
      <div className="admin-actions">
        <button
          className="admin-primary"
          type="button"
          onClick={() => {
            setForm({ supplier: null });
            setNotice("");
          }}
        >
          <strong>Nuevo proveedor</strong>
        </button>
        <button type="button" onClick={() => setReload((v) => v + 1)}>
          Actualizar proveedores
        </button>
      </div>
      {notice && <p role="status">{notice}</p>}
      {accountId !== null && (
        <Modal
          label="Cuenta corriente del proveedor"
          onClose={() => setAccountId(null)}
          wide
        >
          <SupplierAccount
            request={request}
            id={accountId}
            onBack={() => setAccountId(null)}
            onChanged={() => setReload((v) => v + 1)}
          />
        </Modal>
      )}
      {form && (
        <SupplierForm
          key={form.supplier?.id ?? "new"}
          request={request}
          supplier={form.supplier}
          onCancel={() => setForm(null)}
          onSaved={(value) => {
            setNotice(`Proveedor ${value.name} guardado.`);
            setForm(null);
            setInfo(null);
            setReload((v) => v + 1);
          }}
        />
      )}
      <form
        className="clients-filters"
        onSubmit={(e) => {
          e.preventDefault();
          setFilters({ ...draft });
          setPage(1);
          setReload((v) => v + 1);
        }}
      >
        <label>
          Buscar proveedor o CUIT
          <input
            maxLength={100}
            value={draft.search}
            onChange={(e) =>
              setDraft((v) => ({ ...v, search: e.target.value }))
            }
          />
        </label>
        <label>
          Estado del proveedor
          <select
            aria-label="Estado del proveedor"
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
          Situación de cuenta
          <select
            aria-label="Situación de cuenta"
            value={draft.debt}
            onChange={(e) => setDraft((v) => ({ ...v, debt: e.target.value }))}
          >
            <option value="all">Todas</option>
            <option value="pending">Con deuda pendiente</option>
            <option value="overdue">Con deuda vencida</option>
            <option value="credit">Con saldo a favor</option>
            <option value="clear">Saldo cero</option>
          </select>
        </label>
        <button type="submit">
          <strong>Buscar proveedores</strong>
        </button>
      </form>
      {loading && <p role="status">Consultando proveedores…</p>}
      {error && <p role="alert">{error}</p>}
      {!loading && !error && (
        <>
          <p>{rows.total} proveedores encontrados</p>
          <div className="products-table-wrap">
            <table className="products-table">
              <thead>
                <tr>
                  <th>Razón social</th>
                  <th>Saldo con proveedor</th>
                  <th>Deuda vencida</th>
                  <th>Acciones</th>
                </tr>
              </thead>
              <tbody>
                {rows.items.map((row) => (
                  <tr key={row.id}>
                    <th scope="row">
                      {row.name}
                      {!row.active && <small>Dado de baja</small>}
                    </th>
                    <td>
                      {row.credit !== "0.00" ? (
                        <>
                          <strong>{price(row.credit)}</strong>
                          <small>A favor de la distribuidora</small>
                        </>
                      ) : (
                        price(row.debt)
                      )}
                    </td>
                    <td
                      className={
                        row.overdueBalance !== "0.00" ? "supplier-overdue" : ""
                      }
                    >
                      {price(row.overdueBalance)}
                    </td>
                    <td>
                      <div className="admin-actions">
                        <button
                          type="button"
                          onClick={() => setAccountId(row.id)}
                        >
                          <strong>Cuenta corriente</strong>
                        </button>
                        <button type="button" onClick={() => setInfo(row)}>
                          <strong>Información ampliada</strong>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setForm({ supplier: row });
                            setNotice("");
                          }}
                        >
                          <strong>Editar</strong>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {rows.items.length === 0 && (
            <p>No hay proveedores para los filtros elegidos.</p>
          )}
          <div className="admin-pagination">
            <button
              type="button"
              disabled={page === 1}
              onClick={() => setPage((v) => v - 1)}
            >
              Proveedores anteriores
            </button>
            <span>
              Página {page} de {Math.max(1, Math.ceil(rows.total / 10))}
            </span>
            <button
              type="button"
              disabled={page * 10 >= rows.total}
              onClick={() => setPage((v) => v + 1)}
            >
              Más proveedores
            </button>
          </div>
        </>
      )}
      {info && (
        <Modal
          label="Información ampliada del proveedor"
          onClose={() => setInfo(null)}
        >
          <section
            className="suppliers-panel"
            aria-label="Información ampliada del proveedor"
          >
            <h2>{info.name}</h2>
            <dl className="supplier-information">
              {[
                ["CUIT", info.cuit],
                ["Dirección", info.address],
                ["Teléfono", info.phone],
                ["Correo", info.email],
                ["Contacto", info.contact],
              ].map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value || "Sin informar"}</dd>
                </div>
              ))}
            </dl>
            <button type="button" onClick={() => setInfo(null)}>
              Cerrar información ampliada
            </button>
          </section>
        </Modal>
      )}
    </section>
  );
}
