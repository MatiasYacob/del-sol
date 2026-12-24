// #==========# DATOS DE ÓRDENES Y RECEPCIONES #==========#
export type Line = {
  id: number;
  productId: number;
  code: string;
  name: string;
  quantity: number;
  received: number;
  pending: number;
};
export type Receipt = {
  id: number;
  orderId: number;
  orderNumber: number;
  supplierId: number;
  supplierName: string;
  local: number;
  date: string;
  reference: string;
  note: string;
  invoiceId: number | null;
  invoiceNumber: string | null;
  stockTracked: boolean;
  items?: { code: string; name: string; quantity: number }[];
};
export type Order = {
  id: number;
  number: number;
  date: string;
  supplierId: number;
  supplierName: string;
  version: number;
  cancelled: boolean;
  cancelReason: string | null;
  ordered: number;
  received: number;
  state: string;
  items: Line[];
  receipts: Receipt[];
};
export const STATES: Record<string, string> = {
  pending: "Pendiente",
  partial: "Parcial",
  received: "Recibida",
  cancelled: "Anulada",
};
export const today = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Argentina/Buenos_Aires",
  }).format(new Date());
