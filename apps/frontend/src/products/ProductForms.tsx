// #==========# EDICIÓN DE DATOS SEPARADA DE LOS MOVIMIENTOS #==========#
import { useRef, useState } from "react";
import type { FormEvent } from "react";
import type { Brand, Product, RequestApi, Stock } from "./api";
import { ProductRequestError } from "./api";
import { BrandPicker } from "./BrandPicker";

export function ProductForm({
  product,
  request,
  busy,
  save,
  cancel,
}: {
  product: Product | null;
  request: RequestApi;
  busy: boolean;
  save: (body: unknown) => Promise<void>;
  cancel: () => void;
}) {
  const [brand, setBrand] = useState<Brand | null>(
    product ? { id: product.brandId, description: product.brand } : null,
  );
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!brand) return;
    const data = new FormData(event.currentTarget);
    const amount = (name: string) =>
      String(data.get(name) ?? "")
        .trim()
        .replace(",", ".") || null;
    void save({
      code: String(data.get("code")),
      name: String(data.get("name")),
      brandId: brand.id,
      retailPrice: amount("retailPrice"),
      wholesalePrice: amount("wholesalePrice"),
      purchasePrice: amount("purchasePrice"),
    }).catch(() => {});
  }
  return (
    <form onSubmit={submit}>
      <fieldset className="admin-fieldset" disabled={busy}>
        <div className="admin-form-grid">
          <label>
            Código
            <input
              name="code"
              required
              maxLength={20}
              defaultValue={product?.code}
            />
          </label>
          <label>
            Nombre del producto
            <input
              name="name"
              required
              maxLength={100}
              defaultValue={product?.name}
            />
          </label>
        </div>
        <BrandPicker
          request={request}
          selected={brand}
          onChange={setBrand}
          busy={busy}
        />
        <p className="field-hint">
          Precios opcionales, sin separadores de miles y con hasta dos
          decimales. Podés usar coma o punto decimal. Dejá vacío un precio que
          todavía no esté definido.
        </p>
        <div className="admin-form-grid">
          {(
            [
              ["retailPrice", "Precio minorista"],
              ["wholesalePrice", "Precio mayorista"],
              ["purchasePrice", "Precio de compra"],
            ] as const
          ).map(([name, label]) => (
            <label key={name}>
              {label}
              <input
                name={name}
                inputMode="decimal"
                pattern="[0-9]{1,20}([.,][0-9]{1,2})?"
                maxLength={23}
                defaultValue={product?.[name] ?? ""}
                placeholder="0,00"
              />
            </label>
          ))}
        </div>
        <p className="field-hint">
          {product
            ? "Editar estos datos no cambia las existencias."
            : "El producto se crea activo, con stock y mínimo en cero para cada local habilitado. Los ingresos se registran desde Movimientos."}
        </p>
        <div className="admin-actions">
          <button className="admin-primary" disabled={!brand} type="submit">
            {busy ? "Guardando…" : "Guardar producto"}
          </button>
          <button type="button" onClick={cancel}>
            Cancelar
          </button>
        </div>
      </fieldset>
    </form>
  );
}

export function BrandForm({
  brand,
  busy,
  save,
  cancel,
}: {
  brand: Brand | null;
  busy: boolean;
  save: (body: unknown) => Promise<void>;
  cancel: () => void;
}) {
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        void save({ description: String(data.get("description")) }).catch(
          () => {},
        );
      }}
    >
      <fieldset className="admin-fieldset" disabled={busy}>
        <label>
          Descripción de marca
          <input
            name="description"
            maxLength={50}
            required
            defaultValue={brand?.description ?? ""}
          />
        </label>
        <div className="admin-actions product-form-actions">
          <button className="admin-primary" type="submit">
            Guardar marca
          </button>
          <button type="button" onClick={cancel}>
            Cancelar
          </button>
        </div>
      </fieldset>
    </form>
  );
}

export function MinimumForm({
  row,
  busy,
  save,
  cancel,
}: {
  row: Stock;
  busy: boolean;
  save: (body: unknown) => Promise<void>;
  cancel: () => void;
}) {
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        void save({ minimum: String(data.get("minimum")) }).catch(() => {});
      }}
    >
      <fieldset className="admin-fieldset" disabled={busy}>
        <p>
          {row.code} · {row.name} · Local {row.local}
        </p>
        <label>
          Stock mínimo
          <input
            name="minimum"
            type="number"
            min={0}
            max={2147483647}
            step={1}
            required
            defaultValue={row.minimum}
          />
        </label>
        <div className="admin-actions product-form-actions">
          <button className="admin-primary" type="submit">
            Guardar mínimo
          </button>
          <button type="button" onClick={cancel}>
            Cancelar
          </button>
        </div>
      </fieldset>
    </form>
  );
}

export type MovementTarget = {
  productId: number;
  code: string;
  name: string;
  local?: number;
  stock?: number;
};
export function MovementForm({
  target,
  locals,
  busy,
  save,
  cancel,
}: {
  target: MovementTarget;
  locals: number[];
  busy: boolean;
  save: (body: unknown) => Promise<void>;
  cancel: () => void;
}) {
  const requestId = useRef(crypto.randomUUID());
  const [attempt, setAttempt] = useState<Record<string, unknown> | null>(null);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const payload = attempt ?? {
      productId: target.productId,
      local: String(data.get("local")),
      type: String(data.get("type")),
      quantity: String(data.get("quantity")),
      reason: String(data.get("reason")),
      requestId: requestId.current,
    };
    setAttempt(payload);
    try {
      await save(payload);
    } catch (error) {
      // Tras un error de red conservamos exactamente el mismo UUID y los datos.
      if (
        error instanceof ProductRequestError &&
        error.status >= 400 &&
        error.status < 500
      )
        setAttempt(null);
    }
  }
  return (
    <form onSubmit={(event) => void submit(event)}>
      <p>
        {target.code} · {target.name}
      </p>
      <fieldset className="admin-fieldset" disabled={busy || !!attempt}>
        <div className="admin-form-grid">
          <label>
            Local del movimiento
            <select
              name="local"
              defaultValue={target.local ?? locals[0]}
              aria-label="Local del movimiento"
              required
            >
              {locals.map((local) => (
                <option key={local} value={local}>
                  Local {local}
                </option>
              ))}
            </select>
          </label>
          <label>
            Tipo de movimiento
            <select
              name="type"
              aria-label="Tipo de movimiento"
              defaultValue="ingreso"
            >
              <option value="ingreso">Ingreso</option>
              <option value="egreso">Egreso</option>
            </select>
          </label>
          <label>
            Cantidad
            <input
              name="quantity"
              type="number"
              min={1}
              max={2147483647}
              step={1}
              required
            />
          </label>
          <label>
            Motivo
            <input
              name="reason"
              maxLength={200}
              required
              placeholder="Stock inicial, recepción, rotura, vencimiento…"
            />
          </label>
        </div>
      </fieldset>
      <p className="field-hint">
        Se verifica el saldo al confirmar. Las cantidades son unidades enteras;
        un ingreso manual no crea una compra ni una factura.
      </p>
      {attempt && !busy && (
        <p role="status">
          Los datos del intento se conservan para reintentar la misma operación
          sin duplicarla. Antes de iniciar otra operación, consultá el historial
          si no recibiste confirmación.
        </p>
      )}
      <div className="admin-actions">
        <button type="submit" className="admin-primary" disabled={busy}>
          {busy
            ? "Registrando…"
            : attempt
              ? "Reintentar mismo movimiento"
              : "Confirmar movimiento"}
        </button>
        <button type="button" disabled={busy} onClick={cancel}>
          Cancelar
        </button>
      </div>
    </form>
  );
}
