// #==========# GRILLA DE COMPROBANTE: UNA FILA EDITABLE POR PRODUCTO #==========#
import { useEffect, useId, useRef, useState } from "react";
import type { Page, Product, RequestApi } from "../products/api";
import type { Client } from "../clients/api";
import { price } from "../products/api";
import { clientLine, exactAmount, exactCents } from "./commerce-ui";

// Búsqueda compacta compartida por cliente y producto, con teclado y paginación.
function InvoiceLookup<T extends { id: number; name: string }>({
  request,
  path,
  label,
  value,
  onChange,
  disabled,
  optionLabel,
  selectionLabel,
  unavailable,
  caption,
  autoFocus = false,
}: {
  request: RequestApi;
  path: string;
  label: string;
  value: T | null;
  onChange: (item: T | null) => void;
  disabled: boolean;
  optionLabel: (item: T) => string;
  selectionLabel: (item: T) => string;
  unavailable?: (item: T) => boolean;
  caption?: string;
  autoFocus?: boolean;
}) {
  const id = useId(),
    input = useRef<HTMLInputElement>(null),
    editing = useRef(false);
  const [query, setQuery] = useState(value?.name ?? ""),
    [open, setOpen] = useState(false),
    [page, setPage] = useState(1),
    [active, setActive] = useState(0),
    [retry, setRetry] = useState(0);
  const [result, setResult] = useState<Page<T>>({
      items: [],
      total: 0,
      page: 1,
      pageSize: 10,
    }),
    [loading, setLoading] = useState(false),
    [error, setError] = useState("");
  useEffect(() => {
    if (editing.current) {
      editing.current = false;
      return;
    }
    setQuery(value?.name ?? "");
  }, [value]);
  useEffect(() => {
    if (autoFocus) input.current?.focus();
  }, [autoFocus]);
  useEffect(() => {
    if (!open) return;
    const abort = new AbortController();
    setLoading(true);
    setError("");
    setResult({ items: [], total: 0, page: 1, pageSize: 10 });
    const timer = setTimeout(() => {
      request<Page<T>>(
        path +
          "?" +
          new URLSearchParams({
            active: "true",
            search: query,
            page: String(page),
            pageSize: "10",
          }),
        { signal: abort.signal },
      )
        .then((data) => {
          if (!abort.signal.aborted) {
            setResult(data);
            setActive(0);
          }
        })
        .catch((f) => {
          if (!abort.signal.aborted) setError(f.message);
        })
        .finally(() => {
          if (!abort.signal.aborted) setLoading(false);
        });
    }, 200);
    return () => {
      clearTimeout(timer);
      abort.abort();
    };
  }, [request, path, query, page, retry, open]);
  function choose(item: T) {
    if (disabled || unavailable?.(item)) return;
    editing.current = false;
    onChange(item);
    setQuery(item.name);
    input.current?.focus();
    setOpen(false);
  }
  return (
    <div
      className="invoice-lookup"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null))
          setOpen(false);
      }}
    >
      <div className="invoice-lookup-input">
        <input
          ref={input}
          role="combobox"
          aria-label={label}
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls={open ? id : undefined}
          aria-activedescendant={
            open && result.items[active] ? `${id}-${active}` : undefined
          }
          autoComplete="off"
          maxLength={100}
          placeholder="Buscar por código o nombre…"
          disabled={disabled}
          value={query}
          onFocus={() => {
            if (!value) setOpen(true);
          }}
          onChange={(event) => {
            if (value) editing.current = true;
            onChange(null);
            setQuery(event.target.value);
            setPage(1);
            setActive(0);
            setOpen(true);
          }}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              setOpen(false);
              return;
            }
            if (event.key === "ArrowDown" || event.key === "ArrowUp") {
              event.preventDefault();
              setOpen(true);
              setActive((index) =>
                Math.max(
                  0,
                  Math.min(
                    result.items.length - 1,
                    index + (event.key === "ArrowDown" ? 1 : -1),
                  ),
                ),
              );
            }
            if (event.key === "Enter" && open) {
              event.preventDefault();
              const item = result.items[active];
              if (item) choose(item);
            }
          }}
        />
        {value && (
          <button
            type="button"
            disabled={disabled}
            aria-label={`Quitar selección: ${label}`}
            onClick={() => {
              onChange(null);
              setQuery("");
              setPage(1);
              setOpen(true);
              input.current?.focus();
            }}
          >
            ×
          </button>
        )}
      </div>
      {caption && <small className="field-hint">{caption}</small>}
      {open && (
        <div className="invoice-lookup-results">
          {loading && <p role="status">Buscando…</p>}
          {error && (
            <p role="alert">
              {error}{" "}
              <button type="button" onClick={() => setRetry((v) => v + 1)}>
                Reintentar búsqueda
              </button>
            </p>
          )}
          {!loading && !error && !result.items.length && (
            <p>No se encontraron coincidencias.</p>
          )}
          <div id={id} role="listbox" aria-label={`Resultados: ${label}`}>
            {result.items.map((item, index) => (
              <button
                key={item.id}
                id={`${id}-${index}`}
                type="button"
                role="option"
                aria-label={selectionLabel(item)}
                aria-selected={active === index}
                disabled={disabled || unavailable?.(item)}
                onMouseEnter={() => setActive(index)}
                onClick={() => choose(item)}
              >
                {optionLabel(item)}
              </button>
            ))}
          </div>
          {result.total > 10 && (
            <div className="invoice-lookup-pages">
              <button
                type="button"
                disabled={loading || page === 1}
                onClick={() => setPage((v) => v - 1)}
              >
                Resultados anteriores
              </button>
              <small>
                {page} / {Math.ceil(result.total / 10)}
              </small>
              <button
                type="button"
                disabled={loading || page * 10 >= result.total}
                onClick={() => setPage((v) => v + 1)}
              >
                Más resultados
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function InvoiceCustomer({
  request,
  value,
  onChange,
  disabled,
  optional = false,
  emptyCaption,
}: {
  request: RequestApi;
  value: Client | null;
  onChange: (client: Client | null) => void;
  disabled: boolean;
  optional?: boolean;
  emptyCaption?: string;
}) {
  return (
    <div className="invoice-customer">
      <label>Cliente {optional ? "(opcional)" : ""}</label>
      <InvoiceLookup<Client>
        request={request}
        path="/clientes"
        label="Buscar cliente"
        value={value}
        onChange={onChange}
        disabled={disabled}
        optionLabel={(client) =>
          `${client.name} · ${client.zone}${client.cuit ? ` · CUIT ${client.cuit}` : ""}`
        }
        selectionLabel={(client) => `Seleccionar cliente ${client.name}`}
      />
      {value ? (
        <p className="invoice-customer-details">
          {value.cuit ? `CUIT ${value.cuit} · ` : ""}
          {value.address} · {value.zone}
        </p>
      ) : emptyCaption ? (
        <p className="field-hint">{emptyCaption}</p>
      ) : optional ? (
        <p className="field-hint">Sin selección: consumidor final.</p>
      ) : (
        <p className="field-hint">
          Seleccioná el cliente de la cuenta corriente.
        </p>
      )}
    </div>
  );
}

export type SaleDraftLine = {
  key: string;
  product: Product | null;
  quantity: string;
  discount: string;
};
export type SaleGridLine = {
  product: Product;
  quantity: number;
  discount: string;
};
export const emptySaleLine = (): SaleDraftLine => ({
  key: crypto.randomUUID(),
  product: null,
  quantity: "1",
  discount: "0",
});
const unitPrice = (product: Product | null, kind: "retail" | "wholesale") =>
  product
    ? kind === "retail"
      ? product.retailPrice
      : product.wholesalePrice
    : null;
export function inspectSaleLines(
  rows: SaleDraftLine[],
  kind: "retail" | "wholesale",
) {
  let valid = rows.length > 0 && rows.length <= 50,
    gross = 0n,
    discounts = 0n,
    total = 0n;
  const items: SaleGridLine[] = [],
    seen = new Set<number>();
  const details = rows.map((row) => {
    const quantity = Number(row.quantity),
      percent = row.discount.trim().replace(",", "."),
      unit = unitPrice(row.product, kind);
    let error = "";
    if (!row.product) error = "Seleccioná un producto.";
    else if (seen.has(row.product.id))
      error = "El producto ya está en otra fila.";
    else if (
      !Number.isInteger(quantity) ||
      quantity < 1 ||
      quantity > 2147483647
    )
      error = "Cantidad entera mayor que cero.";
    else if (!/^\d{1,2}(\.\d{1,2})?$/.test(percent))
      error = "Bonificación entre 0 y 99,99 %.";
    else if (!unit || exactCents(unit) <= 0n)
      error = "El producto no tiene precio válido.";
    if (row.product) seen.add(row.product.id);
    let subtotal = "0.00",
      off = "0.00";
    if (!error) {
      const raw = exactCents(unit!) * BigInt(quantity);
      subtotal = clientLine(unit!, quantity, percent);
      const net = exactCents(subtotal);
      if (raw > 9999999999999999999999n || net <= 0n)
        error = "Importe fuera de rango.";
      else {
        off = exactAmount(raw - net);
        gross += raw;
        discounts += raw - net;
        total += net;
        items.push({ product: row.product!, quantity, discount: percent });
      }
    }
    if (error) valid = false;
    return { unit, subtotal, discountAmount: off, error };
  });
  if (total > 9999999999999999999999n || discounts > 9999999999999999999999n)
    valid = false;
  return { valid, items, details, gross, discounts, total };
}

export function InvoiceGrid({
  request,
  kind,
  rows,
  onChange,
  disabled,
  documentLabel = "Detalle de la venta",
}: {
  request: RequestApi;
  kind: "retail" | "wholesale";
  rows: SaleDraftLine[];
  onChange: (rows: SaleDraftLine[]) => void;
  disabled: boolean;
  documentLabel?: string;
}) {
  const [focusKey, setFocusKey] = useState<string | null>(null),
    summary = inspectSaleLines(rows, kind);
  function update(key: string, patch: Partial<SaleDraftLine>) {
    onChange(rows.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  }
  return (
    <section className="invoice-detail" aria-label={documentLabel}>
      <div className="invoice-detail-heading">
        <h3>Detalle de productos</h3>
        <span>{rows.filter((row) => row.product).length} / 50 productos</span>
      </div>
      <div
        className="invoice-grid-scroll"
        tabIndex={0}
        aria-label="Grilla de productos con desplazamiento horizontal"
      >
        <table className="invoice-grid">
          <thead>
            <tr>
              {[
                "Código",
                "Producto / descripción",
                "Cant.",
                "U. medida",
                "Precio unitario",
                "% bonif.",
                "Importe bonif.",
                "Subtotal",
                "Quitar",
              ].map((title) => (
                <th key={title} scope="col">
                  {title}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => {
              const detail = summary.details[index];
              return (
                <tr key={row.key}>
                  <td>
                    <input
                      aria-label={`Código fila ${index + 1}`}
                      readOnly
                      value={row.product?.code ?? ""}
                      placeholder="Automático"
                    />
                  </td>
                  <td className="invoice-product-cell">
                    <InvoiceLookup<Product>
                      request={request}
                      path="/productos"
                      label={`Buscar producto fila ${index + 1}`}
                      value={row.product}
                      onChange={(product) => update(row.key, { product })}
                      disabled={disabled}
                      autoFocus={focusKey === row.key}
                      optionLabel={(product) =>
                        `${product.code} · ${product.name} · ${price(unitPrice(product, kind))}`
                      }
                      selectionLabel={(product) =>
                        `Seleccionar producto ${product.code}`
                      }
                      unavailable={(product) =>
                        rows.some(
                          (other) =>
                            other.key !== row.key &&
                            other.product?.id === product.id,
                        ) ||
                        !unitPrice(product, kind) ||
                        exactCents(unitPrice(product, kind)!) <= 0n
                      }
                    />
                    {row.product && detail.error && (
                      <small className="invoice-line-error" role="alert">
                        {detail.error}
                      </small>
                    )}
                  </td>
                  <td>
                    <input
                      aria-label={`Cantidad fila ${index + 1}`}
                      type="number"
                      min="1"
                      max="2147483647"
                      step="1"
                      disabled={disabled}
                      value={row.quantity}
                      onChange={(event) =>
                        update(row.key, { quantity: event.target.value })
                      }
                    />
                  </td>
                  <td>
                    <span className="invoice-unit">Unidad</span>
                  </td>
                  <td>
                    <input
                      aria-label={`Precio unitario fila ${index + 1}`}
                      readOnly
                      value={detail.unit ? price(detail.unit) : "—"}
                    />
                  </td>
                  <td>
                    <input
                      aria-label={`Bonificación fila ${index + 1}`}
                      inputMode="decimal"
                      maxLength={5}
                      disabled={disabled}
                      value={row.discount}
                      onChange={(event) =>
                        update(row.key, { discount: event.target.value })
                      }
                    />
                  </td>
                  <td>
                    <output
                      aria-label={`Importe de bonificación fila ${index + 1}`}
                    >
                      {price(detail.discountAmount)}
                    </output>
                  </td>
                  <td>
                    <output aria-label={`Subtotal fila ${index + 1}`}>
                      <strong>{price(detail.subtotal)}</strong>
                    </output>
                  </td>
                  <td>
                    <button
                      type="button"
                      aria-label={`Quitar fila ${index + 1}`}
                      disabled={disabled}
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => {
                        const next = rows.filter(
                          (other) => other.key !== row.key,
                        );
                        onChange(next.length ? next : [emptySaleLine()]);
                      }}
                    >
                      <strong>×</strong>
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="invoice-add-line">
        <button
          type="button"
          disabled={disabled || rows.length >= 50}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => {
            const row = emptySaleLine();
            onChange([...rows, row]);
            setFocusKey(row.key);
          }}
        >
          <strong>Agregar línea de producto</strong>
        </button>
        <p className="field-hint">
          Buscá por código o descripción. Cantidades en unidades enteras;
          precios del catálogo.
        </p>
      </div>
      <dl className="invoice-totals">
        <div>
          <dt>Subtotal sin bonificar</dt>
          <dd>{price(exactAmount(summary.gross))}</dd>
        </div>
        <div>
          <dt>Bonificación total</dt>
          <dd>{price(exactAmount(summary.discounts))}</dd>
        </div>
        <div className="invoice-grand-total">
          <dt>Importe total estimado</dt>
          <dd>{price(exactAmount(summary.total))}</dd>
        </div>
      </dl>
      {!summary.valid && summary.items.length > 0 && (
        <p className="field-hint">
          Completá o quitá las filas pendientes antes de confirmar.
        </p>
      )}
    </section>
  );
}
