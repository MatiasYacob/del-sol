// #==========# MISMAS FILAS Y TOTALES PARA PANTALLA, IMPRESIÓN Y EXCEL #==========#
import { Injectable } from "@nestjs/common";
import ExcelJS from "exceljs";
import { ReportsRepository } from "./reports.repository.js";
import type { ReportKind, ReportQuery } from "./reports.validation.js";
import type { ReportColumn, ReportData } from "./reports.types.js";
// Excel admite solo 15 cifras significativas; nunca redondear importes grandes.
export function excelValue(
  value: string | number | null,
  type: ReportColumn["type"],
): string | number {
  if (value === null) return "";
  const text = String(value);
  if (type === "money") {
    const digits = text.replace(/[-.]/g, "").replace(/^0+/, "");
    if (
      digits.length <= 15 &&
      Number.isFinite(Number(text)) &&
      Number(text).toFixed(2) === text
    )
      return Number(text);
    return text;
  }
  if (
    type === "integer" &&
    /^-?\d+$/.test(text) &&
    Number.isSafeInteger(Number(text)) &&
    String(Number(text)) === text &&
    text.replace("-", "").length <= 15
  )
    return Number(text);
  return text;
}
@Injectable()
export class ReportsService {
  constructor(private readonly reports: ReportsRepository) {}
  data(actor: string, kind: ReportKind, q: ReportQuery) {
    return this.reports.report(actor, kind, q);
  }
  async workbook(data: ReportData) {
    const book = new ExcelJS.Workbook();
    book.creator = "Distribuidora Del Sol";
    book.created = new Date(data.asOf);
    const sheet = book.addWorksheet("Reporte", {
      views: [{ state: "frozen", ySplit: 5 }],
    });
    sheet.addRow([data.title]);
    sheet.addRow([data.basis]);
    sheet.addRow(["Generado", data.asOf]);
    sheet.addRow([
      "Filtros",
      JSON.stringify({
        ...data.filters,
        page: undefined,
        pageSize: undefined,
        all: undefined,
      }),
    ]);
    const headers = sheet.addRow(data.columns.map((c) => c.label));
    headers.font = { bold: true, color: { argb: "FF292723" } };
    headers.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FFF2B544" },
    };
    for (const row of data.items) {
      const line = sheet.addRow(
        data.columns.map((c) => excelValue(row[c.key] ?? null, c.type)),
      );
      data.columns.forEach((c, i) => {
        const cell = line.getCell(i + 1);
        cell.numFmt =
          typeof cell.value === "number"
            ? c.type === "money"
              ? "#,##0.00"
              : "0"
            : "@";
      });
    }
    sheet.autoFilter = {
      from: { row: 5, column: 1 },
      to: {
        row: Math.max(5, data.items.length + 5),
        column: data.columns.length,
      },
    };
    data.columns.forEach((c, i) => {
      sheet.getColumn(i + 1).width = c.type === "text" ? 30 : 22;
    });
    sheet.getRow(2).height = 50;
    sheet.getRow(2).alignment = { wrapText: true, vertical: "top" };
    sheet.mergeCells(1, 1, 1, data.columns.length);
    sheet.mergeCells(2, 1, 2, data.columns.length);
    sheet.getRow(1).font = { bold: true, size: 16 };
    sheet.pageSetup = {
      orientation: "landscape",
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
    };
    const summary = book.addWorksheet("Totales");
    summary.addRow(["Concepto", "Valor"]);
    summary.getRow(1).font = { bold: true };
    for (const item of data.summary) {
      const r = summary.addRow([item.label, excelValue(item.value, item.type)]);
      r.getCell(2).numFmt =
        typeof r.getCell(2).value === "number"
          ? item.type === "money"
            ? "#,##0.00"
            : "0"
          : "@";
    }
    summary.addRow(["Registros exportados", data.total]);
    summary.addRow(["Criterio", data.basis]);
    summary.addRow([
      "Precisión",
      "Los importes que superan la precisión numérica de Excel se conservan como texto decimal exacto.",
    ]);
    summary.getColumn(1).width = 40;
    summary.getColumn(2).width = 90;
    summary.getColumn(2).alignment = { wrapText: true };
    return Buffer.from(await book.xlsx.writeBuffer());
  }
  async excel(actor: string, kind: ReportKind, q: ReportQuery) {
    const data = await this.data(actor, kind, { ...q, all: true, page: 1 });
    return this.workbook(data);
  }
}
