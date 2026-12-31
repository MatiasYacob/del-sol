// #==========# VENTAS MAYORISTAS, MINORISTAS, DEVOLUCIONES Y CIERRE #==========#
import { useState } from "react";
import { useProductsApi } from "../products/api";
import { SalesPage } from "./SalesPage";
import { RetailPage } from "./RetailPage";
import { ReturnsPage } from "./ReturnsPage";
import { RetailHistory } from "./RetailHistory";
import { RemittanceHistory } from "./RemittanceHistory";
import { CashPage } from "./CashPage";
import "../administration/administration.css";
import "../products/products.css";
import "../clients/clients.css";
import "./sales.css";
export function SalesWorkspace({
  csrfToken,
  onUnauthorized,
  currentUserId,
  roles,
}: {
  csrfToken: string;
  onUnauthorized: () => void;
  currentUserId: string;
  roles: string[];
}) {
  const request = useProductsApi(csrfToken, onUnauthorized),
    [tab, setTab] = useState<string | null>(null),
    [historyKind, setHistoryKind] = useState("wholesale"),
    [target, setTarget] = useState<{
      kind: "retail" | "wholesale";
      id: number;
    } | null>(null);
  function startReturn(kind: "retail" | "wholesale", id: number) {
    setTarget({ kind, id });
    setTab("returns");
  }
  return (
    <section className="administration sales-module">
      <div className="admin-tabs sales-tabs" aria-label="Secciones de ventas">
        {[
          ["retail", "Nueva venta minorista"],
          ["wholesale", "Nueva venta mayorista"],
          ["returns", "Devoluciones"],
          ["cash", "Caja y cierres"],
          ["history", "Historial de remitos"],
        ].map(([id, label]) => (
          <button key={id} aria-pressed={tab === id} onClick={() => setTab(id)}>
            <strong>{label}</strong>
          </button>
        ))}
      </div>
      {tab === "wholesale" ? (
        <SalesPage csrfToken={csrfToken} onUnauthorized={onUnauthorized} />
      ) : tab === "retail" ? (
        <RetailPage request={request} />
      ) : tab === "returns" ? (
        <ReturnsPage request={request} target={target} />
      ) : tab === "history" ? (
        <section aria-label="Historial de remitos y ventas">
          <h2>Historial de remitos</h2>
          <label>
            Tipo de historial
            <select
              aria-label="Tipo de historial"
              value={historyKind}
              onChange={(event) => setHistoryKind(event.target.value)}
            >
              <option value="wholesale">Remitos mayoristas</option>
              <option value="retail">Remitos minoristas</option>
            </select>
          </label>
          {historyKind === "wholesale" ? (
            <RemittanceHistory
              request={request}
              onReturn={(id) => startReturn("wholesale", id)}
            />
          ) : (
            <RetailHistory
              request={request}
              canCorrect={roles.some((role) =>
                ["administrador_sistema", "administrativo_general"].includes(
                  role,
                ),
              )}
              onReturn={(id) => startReturn("retail", id)}
            />
          )}
        </section>
      ) : tab === "cash" ? (
        <CashPage request={request} currentUserId={currentUserId} />
      ) : (
        <p className="admin-description">
          Seleccioná una opción para comenzar.
        </p>
      )}
    </section>
  );
}
