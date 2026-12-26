// #==========# REPORTES REALES: VENTANAS, PAGINACIÓN Y EXCEL COMPLETO #==========#
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import ExcelJS from "exceljs";
export async function reportsFlow({ page, db, output }) {
  const prefix = "ui_report_" + randomBytes(4).toString("hex");
  let brand;
  const products = [];
  try {
    const [b] = await db.execute(
      "INSERT INTO Marca(`Descripción`) VALUES (?)",
      [prefix],
    );
    brand = b.insertId;
    for (let i = 0; i < 12; i++) {
      const [p] = await db.execute(
        "INSERT INTO Produto(`Código`,Nombre,Id_Marca,Precio_Minorista,Precio_Mayorista) VALUES (?,?,?,?,?)",
        [prefix + i, prefix + i, brand, "10.25", "8.50"],
      );
      products.push(p.insertId);
      await db.execute("INSERT INTO producto_estado(producto_id) VALUES (?)", [
        p.insertId,
      ]);
      await db.execute(
        "INSERT INTO Stock_Producto(Id_Producto,Stock,Stock_Minimo,Local) VALUES (?, ?, 3, 1)",
        [p.insertId, i],
      );
    }
    await page
      .getByRole("button", { name: "Administración", exact: true })
      .click();
    await page.getByRole("button", { name: "Reportes", exact: true }).click();
    for (const title of [
      "Ventas del período",
      "Productos más y menos vendidos",
      "Deudas de clientes",
      "Deudas a proveedores",
      "Seguimiento de compras",
      "Stock actual por local",
    ]) {
      const response = page.waitForResponse(
        (r) =>
          r.url().includes("/api/reportes/") && !r.url().includes("/excel"),
      );
      await page.getByRole("button", { name: title, exact: true }).click();
      assert.equal((await response).status(), 200);
      await page
        .getByRole("button", { name: "Descargar Excel", exact: true })
        .waitFor();
    }
    await page.getByLabel("Buscar en el reporte", { exact: true }).fill(prefix);
    await page
      .getByLabel("Local del reporte", { exact: true })
      .selectOption("1");
    let response = page.waitForResponse(
      (r) =>
        r.url().includes("/api/reportes/stock?") && r.url().includes(prefix),
    );
    await page
      .getByRole("button", { name: "Consultar reporte", exact: true })
      .click();
    const data = await (await response).json();
    assert.equal(data.total, 12);
    assert.equal(
      data.charts[0].points.reduce((n, p) => n + Number(p.value), 0),
      12,
    );
    await page
      .getByRole("button", { name: "Ocultar gráficos", exact: true })
      .click();
    assert.equal(await page.locator("#report-charts").isVisible(), false);
    await page
      .getByRole("button", { name: "Mostrar gráficos", exact: true })
      .click();
    assert.equal(await page.locator("#report-charts").isVisible(), true);
    await page.getByText("Página 1 de 2", { exact: true }).waitFor();
    assert.equal(
      await page
        .getByRole("button", { name: "Ver detalle", exact: true })
        .count(),
      10,
    );
    await page
      .getByRole("button", { name: "Ver detalle", exact: true })
      .first()
      .click();
    const detail = page.getByRole("dialog", {
      name: "Detalle del reporte",
      exact: true,
    });
    await detail.waitFor();
    await page.keyboard.press("Escape");
    assert.equal(await detail.count(), 0);
    const downloadEvent = page.waitForEvent("download");
    await page
      .getByRole("button", { name: "Descargar Excel", exact: true })
      .click();
    const download = await downloadEvent;
    const file = output + "/reporte-stock.xlsx";
    await download.saveAs(file);
    const book = new ExcelJS.Workbook();
    await book.xlsx.readFile(file);
    assert.equal(book.getWorksheet("Reporte").rowCount, 17);
    await page
      .getByRole("button", { name: "Imprimir / Guardar PDF", exact: true })
      .click();
    const print = page.getByRole("dialog", {
      name: "Reporte para imprimir",
      exact: true,
    });
    await print.waitFor();
    assert.equal(await print.locator(".report-chart").count(), 1);
    assert.equal(await print.locator("tbody tr").count(), 12);
    await page.pdf({
      path: output + "/reporte-stock.pdf",
      printBackground: true,
      preferCSSPageSize: true,
    });
    await page.keyboard.press("Escape");
    response = page.waitForResponse(
      (r) =>
        r.url().includes("/api/reportes/stock?") && r.url().includes("page=2"),
    );
    await page
      .getByRole("button", { name: "Más resultados", exact: true })
      .click();
    assert.equal((await response).status(), 200);
    await page.getByText("Página 2 de 2", { exact: true }).waitFor();
    assert.equal(
      await page
        .getByRole("button", { name: "Ver detalle", exact: true })
        .count(),
      2,
    );
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({
      path: output + "/reportes-mobile.png",
      fullPage: true,
    });
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth,
      ),
      false,
    );
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.screenshot({
      path: output + "/reportes-desktop.png",
      fullPage: true,
    });
  } finally {
    for (const id of products) {
      await db.execute("DELETE FROM Stock_Producto WHERE Id_Producto=?", [id]);
      await db.execute("DELETE FROM producto_estado WHERE producto_id=?", [id]);
      await db.execute("DELETE FROM Produto WHERE Id=?", [id]);
    }
    if (brand) await db.execute("DELETE FROM Marca WHERE Id=?", [brand]);
  }
}
