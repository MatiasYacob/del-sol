// #==========# REMITO DIGITAL MINORISTA, VINCULADO A LA VENTA GUARDADA #==========#
// La identidad es estable al consultar, imprimir o reintentar una venta.
// Serie separada de Remito.Numero para no duplicar documentos mayoristas ni deuda.
export const retailRemittanceNumber = (saleId: number) =>
  `MIN-${String(saleId).padStart(8, "0")}`;
