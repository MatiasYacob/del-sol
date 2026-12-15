// #==========# CONTRATOS DEL CATÁLOGO Y DINERO COMO TEXTO #==========#
import { useCallback } from "react";
export type Product = {
  id: number;
  code: string;
  name: string;
  brandId: number;
  brand: string | null;
  retailPrice: string | null;
  wholesalePrice: string | null;
  purchasePrice: string | null;
  active: boolean;
};
export type Brand = { id: number; description: string | null };
export type Stock = {
  id: number;
  productId: number;
  code: string;
  name: string;
  stock: number;
  minimum: number;
  local: number;
  active: boolean;
};
export type Page<T> = {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
};
export type StockSnapshot = {
  productId: number;
  code: string;
  name: string;
  local: number;
  stock: number;
  minimum: number;
  quantity: number | null;
  reason: string | null;
};
export type Movement = {
  id: number;
  occurredAt: string;
  actorName: string;
  action: string;
  detail: { before: StockSnapshot | null; after: StockSnapshot | null };
};
export type RequestApi = <T>(path: string, options?: RequestInit) => Promise<T>;
export class ProductRequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export function useProductsApi(
  csrfToken: string,
  onUnauthorized: () => void,
): RequestApi {
  return useCallback(
    async <T>(path: string, options: RequestInit = {}): Promise<T> => {
      const headers = new Headers(options.headers);
      if (options.body) headers.set("Content-Type", "application/json");
      if (options.method && !["GET", "HEAD"].includes(options.method))
        headers.set("X-CSRF-Token", csrfToken);
      let response: Response;
      try {
        response = await fetch("/api" + path, {
          ...options,
          headers,
          credentials: "include",
          cache: "no-store",
        });
      } catch (error) {
        if (options.signal?.aborted) throw error;
        throw new ProductRequestError(
          "No se pudo conectar con el servidor.",
          0,
        );
      }
      if (response.status === 401) {
        onUnauthorized();
        throw new ProductRequestError(
          "Tu sesión venció. Volvé a ingresar.",
          401,
        );
      }
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw new ProductRequestError(
          response.status >= 500
            ? "El servidor no pudo completar la operación. Intentá nuevamente."
            : (body?.message ?? "No se pudo completar la operación."),
          response.status,
        );
      }
      return response.status === 204 ? (undefined as T) : response.json();
    },
    [csrfToken, onUnauthorized],
  );
}

// Formato argentino sin convertir DECIMAL(22,2) a coma flotante de JavaScript.
export function price(value: string | null) {
  if (value === null) return "Sin precio";
  const [whole, fraction = "00"] = value.split(".");
  return (
    "$ " +
    whole.replace(/\B(?=(\d{3})+(?!\d))/g, ".") +
    "," +
    fraction.padEnd(2, "0")
  );
}
export const eventDate = (value: string) =>
  new Intl.DateTimeFormat("es-AR", {
    timeZone: "America/Argentina/Buenos_Aires",
    dateStyle: "short",
    timeStyle: "short",
  }).format(new Date(value));
