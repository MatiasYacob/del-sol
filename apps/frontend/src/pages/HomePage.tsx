import { ReportsPage } from "../reports/ReportsPage";
import { BackupsPage } from "../backups/BackupsPage";
import { AssistantPage } from "../assistant/AssistantPage";
import { QuotesPage } from "../quotes/QuotesPage";
import { PurchasesPage } from "../purchases/PurchasesPage";
import { SuppliersPage } from "../suppliers/SuppliersPage";
import { StockSettingsPage } from "../settings/StockSettingsPage";
import { useProductsApi } from "../products/api";
// #==========# IMPORTACIONES #==========#
import { useState } from "react";
import { homeOptions, type HomeOption } from "./home-options";
import { AdministrationPage } from "../administration/AdministrationPage";
import { AuditPage } from "../audit/AuditPage";
import { ProductsPage } from "../products/ProductsPage";
import { SalesWorkspace } from "../sales/SalesWorkspace";
import { CashModulePage } from "../sales/CashPage";
import { ClientsPage } from "../clients/ClientsPage";

// #==========# MENÚ LATERAL PLEGABLE #==========#
// Una sola sección abierta a la vez. Administración de cuentas solo para administradores.
function Sidebar({
  selected,
  onSelect,
  isAdmin,
  canProducts,
  canSuppliers,
}: {
  selected: HomeOption | null;
  onSelect: (option: HomeOption | null) => void;
  isAdmin: boolean;
  canProducts: boolean;
  canSuppliers: boolean;
}) {
  const [openGroup, setOpenGroup] = useState<string | null>("Operaciones");

  return (
    <aside className="sidebar">
      <a className="brand" href="/" aria-label="Distribuidora Del Sol, inicio">
        <img
          className="brand-logo"
          src="/logo-del-sol.png"
          alt=""
          width="88"
          height="88"
        />
        <span>
          <strong>Del Sol</strong>
          <span className="brand-caption">Distribuidora</span>
        </span>
      </a>

      <nav className="sidebar-nav" aria-label="Opciones del sistema">
        <button
          className={`sidebar-home${!selected ? " is-active" : ""}`}
          onClick={() => onSelect(null)}
          aria-current={!selected ? "page" : undefined}
        >
          Inicio
        </button>

        {(["Operaciones", "Administración"] as const).map((group, index) => {
          const isOpen = openGroup === group;
          const panelId = `sidebar-panel-${index}`;

          return (
            <section className="accordion-section" key={group}>
              <h2>
                <button
                  className="accordion-trigger"
                  id={`sidebar-heading-${index}`}
                  aria-expanded={isOpen}
                  aria-controls={panelId}
                  onClick={() => setOpenGroup(isOpen ? null : group)}
                >
                  {group}
                  <span className="accordion-symbol" aria-hidden="true">
                    {isOpen ? "−" : "+"}
                  </span>
                </button>
              </h2>
              <div
                className="accordion-panel"
                id={panelId}
                aria-labelledby={`sidebar-heading-${index}`}
                hidden={!isOpen}
              >
                {homeOptions
                  .filter(
                    (option) =>
                      option.group === group &&
                      (!["proveedores", "compras"].includes(option.id) ||
                        canSuppliers) &&
                      (![
                        "usuarios",
                        "auditoria",
                        "configuracion_stock",
                        "backups",
                      ].includes(option.id) ||
                        isAdmin) &&
                      (![
                        "productos",
                        "clientes",
                        "ventas",
                        "caja",
                        "presupuestos",
                        "reportes",
                        "chatbot",
                      ].includes(option.id) ||
                        canProducts),
                  )
                  .map((option) => (
                    <button
                      className={`sidebar-option${selected?.id === option.id ? " is-active" : ""}`}
                      key={option.id}
                      onClick={() => onSelect(option)}
                      aria-current={
                        selected?.id === option.id ? "page" : undefined
                      }
                    >
                      {option.name}
                    </button>
                  ))}
              </div>
            </section>
          );
        })}
      </nav>
      <p className="sidebar-note">Sistema de gestión</p>
    </aside>
  );
}

// #==========# ÁREA DE TRABAJO #==========#
export function HomePage({
  csrfToken,
  roles,
  currentUserId,
  onUnauthorized,
}: {
  csrfToken: string;
  roles: string[];
  currentUserId: string;
  onUnauthorized: () => void;
}) {
  const [selected, setSelected] = useState<HomeOption | null>(null);
  const request = useProductsApi(csrfToken, onUnauthorized);
  const canSuppliers = roles.some((role) =>
    ["administrador_sistema", "administrativo_general"].includes(role),
  );
  const isAdmin = roles.includes("administrador_sistema");
  const canProducts = roles.some((role) =>
    [
      "administrador_sistema",
      "administrativo_general",
      "administrativo_ventas",
    ].includes(role),
  );

  return (
    <div className="app-shell">
      <Sidebar
        selected={selected}
        onSelect={setSelected}
        isAdmin={isAdmin}
        canProducts={canProducts}
        canSuppliers={canSuppliers}
      />
      <div className="workspace">
        <header className="workspace-header">
          <span>{selected?.group ?? "Inicio"}</span>
          <span className="preview-label">Distribuidora Del Sol</span>
        </header>
        <main className="home-content" id="main-content">
          <div className="home-heading">
            <p className="eyebrow">
              {selected ? "MÓDULO DEL SISTEMA" : "MENÚ PRINCIPAL"}
            </p>
            <h1>{selected?.name ?? "Bienvenido a Del Sol"}</h1>
            <p className="intro">
              {selected?.description ??
                "Elegí una opción del menú de la izquierda para empezar."}
            </p>
          </div>
          {/* #==========# ESTADO REAL DEL DESARROLLO #==========# */}
          {selected?.id === "backups" && isAdmin ? (
            <BackupsPage
              request={request}
              csrfToken={csrfToken}
              onUnauthorized={onUnauthorized}
            />
          ) : selected?.id === "chatbot" && canProducts ? (
            <AssistantPage request={request} />
          ) : selected?.id === "configuracion_stock" && isAdmin ? (
            <StockSettingsPage request={request} />
          ) : selected?.id === "usuarios" && isAdmin ? (
            <AdministrationPage
              csrfToken={csrfToken}
              currentUserId={currentUserId}
              onUnauthorized={onUnauthorized}
            />
          ) : selected?.id === "auditoria" && isAdmin ? (
            <AuditPage onUnauthorized={onUnauthorized} />
          ) : selected?.id === "productos" && canProducts ? (
            <ProductsPage
              csrfToken={csrfToken}
              onUnauthorized={onUnauthorized}
            />
          ) : selected?.id === "ventas" && canProducts ? (
            <SalesWorkspace
              roles={roles}
              csrfToken={csrfToken}
              onUnauthorized={onUnauthorized}
              currentUserId={currentUserId}
            />
          ) : selected?.id === "caja" && canProducts ? (
            <CashModulePage
              csrfToken={csrfToken}
              onUnauthorized={onUnauthorized}
              currentUserId={currentUserId}
            />
          ) : selected?.id === "reportes" && canProducts ? (
            <ReportsPage
              request={request}
              roles={roles}
              onUnauthorized={onUnauthorized}
            />
          ) : selected?.id === "presupuestos" && canProducts ? (
            <QuotesPage csrfToken={csrfToken} onUnauthorized={onUnauthorized} />
          ) : selected?.id === "compras" && canSuppliers ? (
            <PurchasesPage
              csrfToken={csrfToken}
              onUnauthorized={onUnauthorized}
            />
          ) : selected?.id === "proveedores" && canSuppliers ? (
            <SuppliersPage
              csrfToken={csrfToken}
              onUnauthorized={onUnauthorized}
            />
          ) : selected?.id === "clientes" && canProducts ? (
            <ClientsPage
              csrfToken={csrfToken}
              roles={roles}
              onUnauthorized={onUnauthorized}
            />
          ) : (
            <section className="workspace-notice" aria-live="polite">
              <h2>
                {selected
                  ? "Este módulo está en preparación"
                  : "Tu espacio de trabajo"}
              </h2>
              <p>
                {selected
                  ? "La funcionalidad todavía no está disponible. Podés seleccionar otra opción del menú."
                  : "Desde el menú podés acceder a ventas, productos, clientes y las demás opciones del sistema. Pulsá una sección para desplegar sus opciones."}
              </p>
            </section>
          )}
          {![
            "configuracion_stock",
            "chatbot",
            "backups",
            "usuarios",
            "auditoria",
            "productos",
            "proveedores",
            "compras",
            "presupuestos",
            "reportes",
            "clientes",
            "ventas",
            "caja",
          ].includes(selected?.id ?? "") && (
            <p className="home-note">
              Los módulos comerciales están en preparación.
            </p>
          )}
        </main>
      </div>
    </div>
  );
}
