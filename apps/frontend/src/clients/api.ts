// #==========# CONTRATOS Y CLIENTE HTTP COMPARTIDO #==========#
// Reutiliza cookies, CSRF, errores de red y formato decimal exacto ya probados.
export {
  useProductsApi as useClientsApi,
  ProductRequestError as ClientRequestError,
  price as money,
  eventDate,
} from "../products/api";
export type { RequestApi, Page } from "../products/api";
export type Zone = {
  id: number;
  description: string;
  zoneId?: number;
  zone?: string;
};
export type Client = {
  id: number;
  name: string;
  cuit: string | null;
  address: string;
  phone: string;
  email: string;
  zoneId: number;
  zone: string;
  active: boolean;
  accountId: number;
  balance: string;
  overdue: boolean;
  overdueBalance: string;
  debtAgeDays: number | null;
  oldestDebtAt: string | null;
  nextDueAt: string | null;
  nextDueAmount: string | null;
  daysUntilNextDue: number | null;
};
export type Account = {
  id: number;
  clientId: number;
  balance: string;
  initialBalanceAvailable: boolean;
};
export type MovementSnapshot = {
  amount: string;
  balance: string;
  method?: string;
  reference?: string;
  note?: string;
  reason?: string;
  paymentId?: number | null;
  items?: {
    productId: number;
    name: string;
    quantity: number;
    unitPrice: string;
    total: string;
  }[];
};
export type FinancialMovement = {
  id: number;
  occurredAt: string;
  actorName: string;
  action: string;
  module: string;
  version: number;
  cancelled: boolean;
  correctable: boolean;
  current: MovementSnapshot;
  detail: { before: { balance: string } | null; after: MovementSnapshot };
};
export const METHODS: Record<string, string> = {
  efectivo: "Efectivo",
  transferencia: "Transferencia",
  tarjeta: "Tarjeta",
  cheque: "Cheque",
  otro: "Otro",
};
