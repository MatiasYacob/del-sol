export type QuoteKind = "retail" | "wholesale";
export type QuoteLine = {
  id: number;
  productId: number;
  code: string;
  name: string;
  quantity: number;
  unitPrice: string;
  discount: string;
  totalDiscount: string;
  total: string;
  currentRetailPrice: string | null;
  currentWholesalePrice: string | null;
  brandId: number;
};
export type Quote = {
  id: number;
  number: string;
  kind: QuoteKind;
  date: string;
  clientId: number | null;
  recipientName: string;
  cuit: string | null;
  address: string;
  local: number;
  validUntil: string | null;
  note: string;
  total: string;
  totalDiscount: string;
  version: number;
  cancelled: boolean;
  cancelReason: string | null;
  state: string;
  items: QuoteLine[];
};
export const QUOTE_STATES: Record<string, string> = {
  active: "Vigente",
  expired: "Vencido",
  cancelled: "Anulado",
};
export const QUOTE_KINDS: Record<string, string> = {
  retail: "Minorista",
  wholesale: "Mayorista",
};
export const quoteToday = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Argentina/Buenos_Aires",
  }).format(new Date());
