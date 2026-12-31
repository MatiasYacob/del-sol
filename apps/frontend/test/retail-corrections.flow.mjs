// #==========# VENTANAS Y REINTENTOS REALES; SOLO EN EL RECORRIDO DE CI #==========#
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
export async function retailCorrectionsFlow({ page, db, output }) {
  const prefix = "ui_rc_" + randomBytes(4).toString("hex"),
    origin = new URL(page.url()).origin;
  let brand, product, sale;
  try {
    const [b] = await db.execute(
      "INSERT INTO Marca(`Descripción`) VALUES (?)",
      [prefix],
    );
    brand = b.insertId;
    const [p] = await db.execute(
      "INSERT INTO Produto(`Código`,Nombre,Id_Marca,Precio_Minorista) VALUES (?,?,?,'100.25')",
      [prefix, prefix, brand],
    );
    product = p.insertId;
    await db.execute("INSERT INTO producto_estado(producto_id) VALUES (?)", [
      product,
    ]);
    await db.execute(
      "INSERT INTO Stock_Producto(Id_Producto,Stock,Stock_Minimo,Local) VALUES (?,10,0,1)",
      [product],
    );
    const session = await (
        await page.request.get(origin + "/api/auth/me")
      ).json(),
      headers = { Origin: origin, "X-CSRF-Token": session.csrfToken };
    const post = async (path, data) => {
      const response = await page.request.post(origin + "/api" + path, {
        headers,
        data,
      });
      assert.equal(response.status(), 201, await response.text());
      return response.json();
    };
    const own = await (
      await page.request.get(origin + "/api/caja/propias?state=open&local=1")
    ).json();
    assert.ok(
      own.items.length,
      "El recorrido principal mantiene una caja abierta propia",
    );
    const till = own.items[0];
    const created = await post("/ventas-minoristas", {
      local: 1,
      tillId: till.id,
      items: [{ productId: product, quantity: 2 }],
      payments: [{ amount: "200.50", method: "efectivo" }],
      requestId: randomUUID(),
    });
    sale = created.id;
    if (
      !(await page
        .getByRole("button", { name: "Ventas", exact: true })
        .isVisible())
    )
      await page
        .getByRole("button", { name: "Operaciones", exact: true })
        .click();
    await page.getByRole("button", { name: "Ventas", exact: true }).click();
    await page
      .getByRole("button", { name: "Historial de remitos", exact: true })
      .click();
    await page
      .getByLabel("Tipo de historial", { exact: true })
      .selectOption("retail");
    const row = page
      .locator(".products-table tbody tr")
      .filter({ hasText: created.remittanceNumber });
    await row
      .getByRole("button", { name: "Corregir / Anular", exact: true })
      .click();
    const editing = page.getByRole("dialog", {
      name: `Corregir venta minorista ${created.remittanceNumber}`,
      exact: true,
    });
    await editing.getByLabel("Cantidad fila 1", { exact: true }).fill("1");
    await editing
      .getByRole("button", { name: "Usar el total propuesto", exact: true })
      .click();
    await editing
      .getByLabel("Motivo obligatorio", { exact: true })
      .fill("Cantidad ingresada por error");
    await editing
      .getByLabel("Caja para cobros o reintegros", { exact: true })
      .selectOption(String(till.id));
    await editing
      .getByRole("button", { name: "Revisar corrección", exact: true })
      .click();
    let confirmation = page.getByRole("dialog", {
      name: "Confirmar corrección de venta",
      exact: true,
    });
    await confirmation
      .getByRole("heading", { name: "Después", exact: true })
      .waitFor();
    await confirmation.getByRole("checkbox").check();
    await page.route(
      `**/api/ventas-minoristas/${sale}/correcciones`,
      async (route) => {
        const response = await route.fetch();
        assert.equal(response.status(), 201);
        await route.abort();
      },
      { times: 1 },
    );
    await confirmation
      .getByRole("button", { name: "Confirmar corrección", exact: true })
      .click();
    await confirmation
      .getByRole("button", {
        name: "Reintentar la misma operación",
        exact: true,
      })
      .click();
    await editing
      .getByRole("heading", {
        name: "Corrección guardada · Versión 1",
        exact: true,
      })
      .waitFor();
    const [versions] = await db.execute(
      "SELECT COUNT(*) AS total FROM venta_minorista_correccion WHERE venta_id=?",
      [sale],
    );
    assert.equal(versions[0].total, 1);
    await editing
      .getByRole("button", {
        name: "Ver / Imprimir remito",
        exact: true,
      })
      .click();
    const document = page.getByRole("dialog", {
      name: "Documento de venta",
      exact: true,
    });
    await document
      .getByText("Versión 1 · Corregida", { exact: true })
      .waitFor();
    await page.emulateMedia({ media: "print" });
    await page.pdf({ path: output + "/minorista-corregida.pdf", format: "A4" });
    await page.emulateMedia({ media: "screen" });
    await document
      .getByRole("button", { name: "Cerrar documento", exact: true })
      .click();
    await editing
      .getByRole("button", { name: "Terminar", exact: true })
      .click();
    await row
      .getByRole("button", { name: "Historial de cambios", exact: true })
      .click();
    const history = page.getByRole("dialog", {
      name: `Historial de correcciones de venta ${sale}`,
      exact: true,
    });
    await history.locator("summary").click();
    assert.match(await history.innerText(), /Cantidad ingresada por error/);
    await history
      .getByRole("button", { name: "Cerrar ventana", exact: true })
      .click();
    await page.setViewportSize({ width: 390, height: 844 });
    await row
      .getByRole("button", { name: "Corregir / Anular", exact: true })
      .click();
    await editing
      .getByLabel("Motivo obligatorio", { exact: true })
      .fill("Comprobante duplicado");
    await editing
      .getByLabel("Caja para cobros o reintegros", { exact: true })
      .selectOption(String(till.id));
    await editing
      .getByRole("button", { name: "Anular venta", exact: true })
      .click();
    confirmation = page.getByRole("dialog", {
      name: "Confirmar anulación de venta",
      exact: true,
    });
    await confirmation.getByRole("checkbox").check();
    await confirmation
      .getByRole("button", { name: "Confirmar anulación", exact: true })
      .click();
    await editing
      .getByRole("heading", { name: "Venta anulada · Versión 2", exact: true })
      .waitFor();
    await page.screenshot({
      path: output + "/minorista-anulada-movil.png",
      fullPage: true,
    });
    await editing
      .getByRole("button", { name: "Terminar", exact: true })
      .click();
    await row.getByText("ANULADA", { exact: true }).waitFor();
    assert.equal(
      await row
        .getByRole("button", { name: `Devolver venta ${sale}`, exact: true })
        .isDisabled(),
      true,
    );
    const [stock] = await db.execute(
      "SELECT Stock FROM Stock_Producto WHERE Id_Producto=? AND Local=1",
      [product],
    );
    assert.equal(stock[0].Stock, 10);
    await page.setViewportSize({ width: 1440, height: 1000 });
    console.log(
      "Correcciones minoristas UI: revisión, reintento único, historial, impresión y anulación en ventanas; móvil y stock restaurado.",
    );
  } finally {
    if (sale) {
      await db.execute(
        "DELETE m FROM Movimiento_Caja m JOIN Cobro_Minorista p ON p.Id=m.Id_Cobro_Minorista WHERE p.Id_Venta_Minorista=?",
        [sale],
      );
      await db.execute(
        "DELETE FROM venta_minorista_correccion WHERE venta_id=?",
        [sale],
      );
      await db.execute("DELETE FROM operacion_stock WHERE minorista_id=?", [
        sale,
      ]);
      await db.execute(
        "DELETE FROM Cobro_Minorista WHERE Id_Venta_Minorista=?",
        [sale],
      );
      await db.execute(
        "DELETE FROM Detalle_Venta_Minorista WHERE Id_Venta_Minorista=?",
        [sale],
      );
      await db.execute("DELETE FROM Venta_Minorista WHERE Id=?", [sale]);
    }
    if (product) {
      await db.execute("DELETE FROM Stock_Producto WHERE Id_Producto=?", [
        product,
      ]);
      await db.execute("DELETE FROM producto_estado WHERE producto_id=?", [
        product,
      ]);
      await db.execute("DELETE FROM Produto WHERE Id=?", [product]);
    }
    if (brand) await db.execute("DELETE FROM Marca WHERE Id=?", [brand]);
  }
}
