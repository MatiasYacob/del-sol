// #==========# ESTADOS DEL DIAGRAMA 2026 Y RESPUESTAS DE SOLO CONSULTA #==========#
export type AssistantKind = "price" | "stock" | "information" | "account";
export type AssistantStep =
  | "menu"
  | "products"
  | "clients"
  | "await-product"
  | "await-client"
  | "select-client"
  | "result"
  | "ended";
export type SearchBy = "cuit" | "name";
export type AssistantState = {
  step: AssistantStep;
  kind: AssistantKind | null;
  productCode?: string;
  clientId?: number;
  search?: string;
  searchBy?: SearchBy;
  page: number;
  allowedIds: number[];
};
export type AssistantProduct = {
  id: number;
  code: string;
  name: string;
  brand: string | null;
  active: boolean;
  retailPrice: string | null;
  wholesalePrice: string | null;
};
export type AssistantClient = {
  id: number;
  name: string;
  cuit: string | null;
  address: string;
  phone: string | null;
  email: string | null;
  zone: string;
  active: boolean;
};
export type AssistantAccount = {
  balance: string;
  overdueBalance: string;
  nextDueAmount: string | null;
  nextDueAt: string | null;
  daysUntilNextDue: number | null;
};
export type AssistantResult =
  | { kind: "price"; product: AssistantProduct }
  | {
      kind: "stock";
      product: AssistantProduct;
      stocks: {
        local: number;
        stock: number;
        minimum: number;
        level: "Disponible" | "Bajo mínimo" | "Agotado";
      }[];
    }
  | { kind: "information"; client: AssistantClient }
  | { kind: "account"; client: AssistantClient; account: AssistantAccount };
export type AssistantChoice = {
  id: number;
  name: string;
  cuit: string | null;
  zone: string;
  active: boolean;
};
export type AssistantView = {
  id: string;
  version: number;
  step: AssistantStep;
  kind: AssistantKind | null;
  message: string;
  asOf: string;
  choices?: {
    items: AssistantChoice[];
    total: number;
    page: number;
    pageSize: number;
  };
  result?: AssistantResult;
};
export type AssistantDetail = {
  asOf: string;
  result: AssistantResult;
  movements?: {
    items: {
      id: number;
      occurredAt: string;
      action: string;
      amount: string | null;
      cancelled: boolean;
      corrected: boolean;
    }[];
    total: number;
    page: number;
    pageSize: number;
  };
};
