// #==========# DOCUMENTOS VIGENTES; DEVOLUCIONES SEGÚN SU PROPIA FECHA #==========#
// Unir documentos y no sus líneas evita multiplicar los importes de cabecera.
import { retailCorrectionJoin, retailActive } from "../sales/retail-state.js";
export const SALES_SQL = `
 SELECT v.Id AS sourceId,'retail' AS mode,'sale' AS movement,'Venta minorista' AS document,CONCAT('MIN-',LPAD(v.Id,GREATEST(8,LENGTH(v.Id)),'0')) AS number,COALESCE(c.Nombre,'Consumidor final') AS recipient,v.Local AS local,TIMESTAMPDIFF(MICROSECOND,'1970-01-01',v.Fecha) DIV 1000 AS eventMs,v.Monto_Total AS amount,v.Descuento_Total AS discount
 FROM Venta_Minorista v LEFT JOIN Cliente c ON c.id=v.Id_Cliente ${retailCorrectionJoin} WHERE ${retailActive}
 UNION ALL
 SELECT r.Id,'wholesale','sale','Venta mayorista',CAST(r.Numero AS CHAR),c.Nombre,o.local,o.fecha_ms,r.Monto_Total,r.Descuento_Total
 FROM Remito r JOIN remito_operacion o ON o.remito_id=r.Id JOIN Cliente c ON c.id=r.Id_Cliente LEFT JOIN movimiento_correccion k ON k.remito_id=r.Id WHERE COALESCE(k.anulado,0)=0
 UNION ALL
 SELECT n.Id,IF(n.Id_Remito IS NULL,'retail','wholesale'),'return',IF(n.Id_Remito IS NULL,'Devolución minorista','Devolución mayorista'),CONCAT('NC-',n.Id),COALESCE(c.Nombre,'Consumidor final'),n.Local,TIMESTAMPDIFF(MICROSECOND,'1970-01-01',n.Fecha) DIV 1000,n.Monto_Total,0.00
 FROM Nota_Credito n LEFT JOIN Remito r ON r.Id=n.Id_Remito LEFT JOIN Venta_Minorista v ON v.Id=n.Id_Venta_Minorista LEFT JOIN Cliente c ON c.id=COALESCE(r.Id_Cliente,v.Id_Cliente)`;
export const PRODUCT_EVENTS_SQL = `
 SELECT d.Id_Producto AS productId,'retail' AS mode,v.Local AS local,TIMESTAMPDIFF(MICROSECOND,'1970-01-01',v.Fecha) DIV 1000 AS eventMs,d.Cantidad AS sold,0 AS returned FROM Detalle_Venta_Minorista d JOIN Venta_Minorista v ON v.Id=d.Id_Venta_Minorista ${retailCorrectionJoin} WHERE ${retailActive}
 UNION ALL
 SELECT d.Id_Producto,'wholesale',o.local,o.fecha_ms,d.Cantidad,0 FROM Detalle_Remito d JOIN Remito r ON r.Id=d.Id_Remito JOIN remito_operacion o ON o.remito_id=r.Id LEFT JOIN movimiento_correccion k ON k.remito_id=r.Id WHERE COALESCE(k.anulado,0)=0
 UNION ALL
 SELECT COALESCE(dr.Id_Producto,dm.Id_Producto),IF(n.Id_Remito IS NULL,'retail','wholesale'),n.Local,TIMESTAMPDIFF(MICROSECOND,'1970-01-01',n.Fecha) DIV 1000,0,d.Cantidad FROM Detalle_Nota_Credito d JOIN Nota_Credito n ON n.Id=d.Id_Nota_Credito LEFT JOIN Detalle_Remito dr ON dr.Id=d.Id_Detalle_Remito LEFT JOIN Detalle_Venta_Minorista dm ON dm.Id=d.Id_Detalle_Venta_Minorista`;
