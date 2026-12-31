// #==========# DOCUMENTO IMPRIMIBLE; EL NAVEGADOR PERMITE GUARDAR COMO PDF #==========#
import { useLayoutEffect, useRef, useState } from "react";
import { Modal } from "../components/Modal";
import type { RequestApi } from "../products/api";
import { price, eventDate } from "../products/api";
import "./sales.css";
export type SaleDocument = {
  id: number;
  kind: string;
  number: string;
  clientId: number | null;
  clientName?: string;
  cuit?: string | null;
  address?: string;
  date: string;
  local: number;
  amount: string;
  discount?: string;
  note: string;
  cancelled?: boolean;
  version?: number;
  correctionReason?: string;
  correctedAt?: string | null;
  applied?: string;
  refunds?: { amount: string; method: string }[];
  wholesaleId?: number | null;
  retailId?: number | null;
  sourceNumber?: string;
  items: {
    detailId: number;
    productId: number;
    name: string;
    code: string;
    quantity: number;
    unitPrice: string;
    discount?: string;
    total?: string;
    amount?: string;
    returned?: number;
  }[];
};
export function DocumentView({
  data,
  close,
}: {
  data: SaleDocument;
  close: () => void;
}) {
  return (
    <Modal
      label="Documento de venta"
      onClose={close}
      wide
      className="sales-print-root"
    >
      <div className="sales-print-tools">
        <button onClick={() => window.print()}>
          <strong>Imprimir / Guardar PDF</strong>
        </button>
        <button onClick={close}>Cerrar documento</button>
      </div>
      <article className="sales-print-sheet">
        <header>
          <img
            src="/logo-del-sol.png"
            alt="Distribuidora Del Sol"
            width="80"
            height="80"
          />
          <div>
            <h1>
              {data.kind === "credit"
                ? "Nota de crédito"
                : data.kind === "retail"
                  ? "Remito minorista"
                  : "Remito"}{" "}
              {data.number}
            </h1>
            <p>Documento informativo sin valor fiscal</p>
          </div>
        </header>
        {data.cancelled && (
          <p>
            <strong>ANULADO</strong>
          </p>
        )}
        {data.version !== undefined && data.version > 0 && (
          <p>
            <strong>
              Versión {data.version}
              {data.cancelled ? " · Anulada" : " · Corregida"}
            </strong>
            {data.correctedAt ? ` · ${eventDate(data.correctedAt)}` : ""}
            <br />
            Motivo: {data.correctionReason}
          </p>
        )}
        <p>
          {eventDate(data.date)} · Local {data.local}
        </p>
        {data.clientName && (
          <p>
            <strong>{data.clientName}</strong>
            <br />
            {data.cuit ? `CUIT: ${data.cuit}` : ""}
            <br />
            {data.address}
          </p>
        )}
        {data.kind === "credit" && (
          <p>
            Origen:{" "}
            {data.wholesaleId
              ? `Remito ${data.wholesaleId}`
              : `Remito minorista ${data.sourceNumber ?? data.retailId}`}
          </p>
        )}
        <table>
          <thead>
            <tr>
              <th>Producto</th>
              <th>Cantidad</th>
              <th>Precio unitario</th>
              <th>Descuento %</th>
              <th>Importe</th>
            </tr>
          </thead>
          <tbody>
            {data.items.map((line, i) => (
              <tr key={line.detailId ?? i}>
                <td>
                  {line.code} · {line.name}
                </td>
                <td>{line.quantity}</td>
                <td>{price(line.unitPrice)}</td>
                <td>{line.discount ?? "—"}</td>
                <td>{price(line.total ?? line.amount ?? "0.00")}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {data.discount && <p>Descuentos: {price(data.discount)}</p>}
        <p className="sales-document-total">
          <strong>
            {data.cancelled ? "Total de referencia (anulado)" : "Total"}:{" "}
            {price(data.amount)}
          </strong>
        </p>
        {data.applied && (
          <p>Aplicado a cuenta corriente: {price(data.applied)}</p>
        )}
        <p>{data.note}</p>
      </article>
    </Modal>
  );
}
export function DocumentButton({
  request,
  kind,
  id,
  label,
}: {
  request: RequestApi;
  kind: "wholesale" | "retail" | "credit";
  id: number;
  label?: string;
}) {
  const [data, setData] = useState<SaleDocument | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);
  // Devolver el foco en el mismo render de cierre, sin un callback tardío
  // que pueda interrumpir la escritura en el siguiente campo.
  useLayoutEffect(() => {
    if (data) wasOpen.current = true;
    else if (wasOpen.current) {
      wasOpen.current = false;
      opener.current?.focus({ preventScroll: true });
    }
  }, [data]);
  return (
    <>
      <button
        ref={opener}
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError("");
          try {
            setData(
              await request<SaleDocument>(
                (kind === "wholesale"
                  ? "/ventas/"
                  : kind === "retail"
                    ? "/ventas-minoristas/"
                    : "/notas-credito/") + id,
              ),
            );
          } catch (f) {
            setError((f as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <strong>
          {label ?? (kind === "retail" ? "Imprimir remito" : "Ver / Imprimir")}
        </strong>
      </button>
      {error && <p role="alert">{error}</p>}
      {data && <DocumentView data={data} close={() => setData(null)} />}
    </>
  );
}
