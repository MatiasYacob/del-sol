// #==========# CONTRATOS DEL PROVEEDOR Y SU CUENTA #==========#
export type Supplier = {
  id: number;
  name: string;
  cuit: string | null;
  address: string;
  phone: string | null;
  email: string | null;
  contact: string | null;
  active: boolean;
  balance: string;
  debt: string;
  credit: string;
  overdueBalance: string;
};
export type SupplierKind = "invoice" | "payment" | "credit";
export type SupplierMovement = {
  id: number;
  kind: SupplierKind;
  number: string;
  amount: string;
  date: string;
  dueDate: string | null;
  pending: string;
  method: number | null;
  reason: string | null;
  invoiceId: number | null;
};
export type SupplierApplication = {
  id: number;
  invoiceId: number;
  invoiceNumber: string;
  paymentId: number | null;
  creditId: number | null;
  amount: string;
};
export const SUPPLIER_KINDS = {
  invoice: "Factura",
  payment: "Pago",
  credit: "Nota de crédito",
};
export const SUPPLIER_PAYMENTS = {
  efectivo: "Efectivo",
  transferencia: "Transferencia",
  tarjeta: "Tarjeta",
  cheque: "Cheque",
  otro: "Otro",
};
export const paymentName = (id: number | null) =>
  id === null ? "—" : (Object.values(SUPPLIER_PAYMENTS)[id - 1] ?? "—");
export const supplierToday = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Argentina/Buenos_Aires",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
export const supplierDate = (value: string | null) =>
  value ? value.split("-").reverse().join("/") : "—";
