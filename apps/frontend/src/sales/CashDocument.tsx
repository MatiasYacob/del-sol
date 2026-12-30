// #==========# VENTANA IMPRIMIBLE CON TODOS LOS MOVIMIENTOS DEL TURNO #==========#
import { useLayoutEffect, useRef, useState } from "react";
import { Modal } from "../components/Modal";
import { eventDate, price, type RequestApi } from "../products/api";
import { METHODS } from "../clients/api";
import "./sales.css";
import "./cash-document.css";

export type CashDocument = {
  id: number;
  kind: "arqueo" | "cierre";
  asOf: string;
  local: number;
  userId: string;
  username: string;
  responsibleName: string | null;
  openedAt: string;
  closedAt: string | null;
  fund: string;
  declared: string | null;
  difference: string | null;
  openingNote: string;
  closingNote: string | null;
  summary: {
    expectedCash: string;
    income: string;
    expense: string;
    net: string;
    methods: { method: string; income: string; expense: string; net: string }[];
  };
  movements: {
    id: number;
    occurredAt: string;
    type: string;
    method: string;
    amount: string;
    reason: string;
    paymentId: number | null;
    collectionId: number | null;
    refundId: number | null;
  }[];
};

function CashDocumentView({
  data,
  onClose,
}: {
  data: CashDocument;
  onClose: () => void;
}) {
  const closed = data.kind === "cierre";
  const difference =
    data.difference === null
      ? "Sin dato"
      : data.difference === "0.00"
        ? "Sin diferencia"
        : data.difference.startsWith("-")
          ? "Faltante"
          : "Sobrante";
  return (
    <Modal
      label={`Comprobante de caja ${data.id}`}
      onClose={onClose}
      wide
      className="sales-print-root"
    >
      <div className="sales-print-tools">
        <button onClick={() => window.print()}>
          <strong>Imprimir / Guardar PDF</strong>
        </button>
        <button onClick={onClose}>Cerrar comprobante</button>
      </div>
      <article className="sales-print-sheet cash-receipt">
        <header>
          <img
            src="/logo-del-sol.png"
            alt="Distribuidora Del Sol"
            width="80"
            height="80"
          />
          <div>
            <h1>{closed ? "Cierre de caja" : "Arqueo de caja"}</h1>
            <p>
              <strong>
                {closed
                  ? "DEFINITIVO · CAJA CERRADA"
                  : "PROVISORIO · CAJA ABIERTA"}
              </strong>
            </p>
            <p>
              Caja N° {data.id} · Local {data.local}
            </p>
          </div>
        </header>
        <dl className="cash-receipt-meta">
          <div>
            <dt>Usuario responsable</dt>
            <dd>
              {data.responsibleName || data.username} · {data.username} (ID{" "}
              {data.userId})
            </dd>
          </div>
          <div>
            <dt>Apertura</dt>
            <dd>{eventDate(data.openedAt)}</dd>
          </div>
          <div>
            <dt>{closed ? "Cierre" : "Estado"}</dt>
            <dd>{data.closedAt ? eventDate(data.closedAt) : "Caja abierta"}</dd>
          </div>
          <div>
            <dt>Consulta para impresión</dt>
            <dd>{eventDate(data.asOf)}</dd>
          </div>
        </dl>
        {!closed && (
          <p className="cash-receipt-warning">
            Este arqueo refleja los movimientos registrados al consultar. La
            caja sigue abierta y puede recibir nuevas operaciones.
          </p>
        )}
        <h2>Resumen por medio de pago</h2>
        <p>
          Los ingresos corresponden a cobros de este turno, incluidos pagos de
          cuenta corriente. El fondo inicial se muestra por separado.
        </p>
        <div className="cash-receipt-table">
          <table>
            <thead>
              <tr>
                <th scope="col">Medio de pago</th>
                <th scope="col">Ingresos</th>
                <th scope="col">Egresos</th>
                <th scope="col">Neto</th>
              </tr>
            </thead>
            <tbody>
              {data.summary.methods.map((m) => (
                <tr key={m.method}>
                  <th scope="row">{METHODS[m.method] ?? m.method}</th>
                  <td>{price(m.income)}</td>
                  <td>{price(m.expense)}</td>
                  <td>{price(m.net)}</td>
                </tr>
              ))}
              {!data.summary.methods.length && (
                <tr>
                  <td colSpan={4}>Sin movimientos registrados.</td>
                </tr>
              )}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row">Total de movimientos</th>
                <td>{price(data.summary.income)}</td>
                <td>{price(data.summary.expense)}</td>
                <td>{price(data.summary.net)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
        <dl className="cash-receipt-meta cash-receipt-totals">
          <div>
            <dt>Fondo inicial</dt>
            <dd>
              <strong>{price(data.fund)}</strong>
            </dd>
          </div>
          <div>
            <dt>Efectivo esperado</dt>
            <dd>
              <strong>{price(data.summary.expectedCash)}</strong>
            </dd>
          </div>
          {closed && (
            <>
              <div>
                <dt>Efectivo declarado</dt>
                <dd>
                  <strong>
                    {data.declared === null ? "Sin dato" : price(data.declared)}
                  </strong>
                </dd>
              </div>
              <div>
                <dt>Diferencia · {difference}</dt>
                <dd>
                  <strong>
                    {data.difference === null
                      ? "Sin dato"
                      : price(data.difference)}
                  </strong>
                </dd>
              </div>
            </>
          )}
        </dl>
        <p>
          El efectivo esperado incluye el fondo inicial y los ingresos en
          efectivo, descontando los egresos en efectivo.
        </p>
        {closed && (
          <p>
            La diferencia es el efectivo declarado menos el esperado. Los
            totales corresponden al resumen conservado al cerrar.
          </p>
        )}
        <section className="cash-receipt-notes">
          <h2>Observaciones</h2>
          <p>
            <strong>Apertura:</strong>{" "}
            {data.openingNote || "Sin observaciones."}
          </p>
          {closed && (
            <p>
              <strong>Cierre:</strong>{" "}
              {data.closingNote || "Sin observaciones."}
            </p>
          )}
        </section>
        <h2>Movimientos del turno ({data.movements.length})</h2>
        <div className="cash-receipt-table cash-receipt-movements">
          <table>
            <thead>
              <tr>
                {[
                  "N°",
                  "Fecha",
                  "Movimiento",
                  "Medio",
                  "Importe",
                  "Origen y motivo",
                ].map((title) => (
                  <th key={title} scope="col">
                    {title}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.movements.map((m) => (
                <tr key={m.id}>
                  <td>{m.id}</td>
                  <td>{eventDate(m.occurredAt)}</td>
                  <td>{m.type === "ingreso" ? "Ingreso" : "Egreso"}</td>
                  <td>{METHODS[m.method] ?? m.method}</td>
                  <td>{price(m.amount)}</td>
                  <td>
                    {m.paymentId !== null
                      ? `Pago de cuenta corriente #${m.paymentId}`
                      : m.collectionId !== null
                        ? `Cobro minorista #${m.collectionId}`
                        : m.refundId !== null
                          ? `Reintegro #${m.refundId}`
                          : "Movimiento de caja"}
                    {m.reason && (
                      <>
                        <br />
                        {m.reason}
                      </>
                    )}
                  </td>
                </tr>
              ))}
              {!data.movements.length && (
                <tr>
                  <td colSpan={6}>Sin movimientos registrados.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <footer>
          <p>
            Distribuidora Del Sol · Comprobante interno de caja · Importes
            expresados en pesos.
          </p>
        </footer>
      </article>
    </Modal>
  );
}

export function CashDocumentButton({
  request,
  id,
  closed,
  justClosed = false,
}: {
  request: RequestApi;
  id: number;
  closed: boolean;
  justClosed?: boolean;
}) {
  const [data, setData] = useState<CashDocument | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const opener = useRef<HTMLButtonElement>(null),
    wasOpen = useRef(false);
  useLayoutEffect(() => {
    if (data) wasOpen.current = true;
    else if (wasOpen.current) {
      wasOpen.current = false;
      opener.current?.focus({ preventScroll: true });
    }
  }, [data]);
  return (
    <div className="cash-document-action">
      <button
        ref={opener}
        disabled={busy}
        type="button"
        onClick={async () => {
          setBusy(true);
          setError("");
          try {
            setData(await request<CashDocument>(`/caja/${id}/comprobante`));
          } catch (e) {
            setError(
              e instanceof Error
                ? e.message
                : "No se pudo cargar el comprobante.",
            );
          } finally {
            setBusy(false);
          }
        }}
      >
        <strong>
          {busy
            ? "Preparando comprobante…"
            : closed
              ? justClosed
                ? "Ver comprobante de cierre"
                : "Ver / imprimir cierre"
              : "Imprimir arqueo"}
        </strong>
      </button>
      {error && <p role="alert">{error}</p>}
      {data && <CashDocumentView data={data} onClose={() => setData(null)} />}
    </div>
  );
}
