// #==========# COMPRAS REALES: VENTANAS, PARCIALES Y FACTURA SIN DEUDA DUPLICADA #==========#
import assert from "node:assert/strict";
import { randomBytes, randomInt } from "node:crypto";
export async function purchasesFlow({ page, db, output }) {
  const prefix = "ui_buy_" + randomBytes(4).toString("hex"),
    number = randomInt(1, 2147483647);
  let supplier, brand, product, orderId, invoice;
  try {
    const [s] = await db.execute(
      "INSERT INTO Proveedor(Razon_Social,`Dirección`) VALUES (?,?)",
      [prefix, "Test"],
    );
    supplier = s.insertId;
    await db.execute("INSERT INTO proveedor_estado(proveedor_id) VALUES (?)", [
      supplier,
    ]);
    await db.execute(
      "INSERT INTO Cuenta_Con_Proveedor(Id_Proveedor,Monto_total) VALUES (?,100)",
      [supplier],
    );
    const [b] = await db.execute(
      "INSERT INTO Marca(`Descripción`) VALUES (?)",
      [prefix],
    );
    brand = b.insertId;
    const [p] = await db.execute(
      "INSERT INTO Produto(`Código`,Nombre,Id_Marca) VALUES (?,?,?)",
      [prefix, prefix, brand],
    );
    product = p.insertId;
    await db.execute("INSERT INTO producto_estado(producto_id) VALUES (?)", [
      product,
    ]);
    const [f] = await db.execute(
      "INSERT INTO Factura(Numero,Monto,Id_Proveedor,`Fecha_emisión`,Fecha_Vencimiento) VALUES (?,100,?,'2020-01-01','2020-02-01')",
      [prefix.slice(0, 13), supplier],
    );
    invoice = f.insertId;
    await page
      .getByRole("button", { name: "Órdenes de compra", exact: true })
      .click();
    await page
      .getByRole("button", { name: "Nueva orden de compra", exact: true })
      .click();
    let modal = page.getByRole("dialog", {
      name: "Nueva orden de compra",
      exact: true,
    });
    await modal
      .getByLabel("Número de orden", { exact: true })
      .fill(String(number));
    await modal.getByLabel("Buscar proveedor", { exact: true }).fill(prefix);
    await modal
      .getByRole("button", { name: "Buscar proveedor", exact: true })
      .click();
    await modal
      .getByRole("option", { name: prefix, exact: true })
      .waitFor({ state: "attached" });
    await modal
      .getByLabel("Proveedor disponible", { exact: true })
      .selectOption(String(supplier));
    await modal.getByLabel("Buscar producto", { exact: true }).fill(prefix);
    await modal
      .getByRole("button", { name: "Buscar producto", exact: true })
      .click();
    await modal
      .getByRole("option", { name: `${prefix} · ${prefix}`, exact: true })
      .waitFor({ state: "attached" });
    await modal
      .getByLabel("Producto disponible", { exact: true })
      .selectOption(String(product));
    await modal
      .getByLabel(`Cantidad pedida ${prefix}`, { exact: true })
      .fill("10");
    await modal
      .getByRole("button", { name: "Guardar orden", exact: true })
      .click();
    modal = page.getByRole("dialog", {
      name: "Detalle de orden de compra",
      exact: true,
    });
    await modal
      .getByRole("button", { name: "Registrar recepción", exact: true })
      .waitFor();
    const [o] = await db.execute("SELECT Id FROM Orden_Compra WHERE Numero=?", [
      number,
    ]);
    orderId = o[0].Id;
    for (const [quantity, local, reference] of [
      [6, 1, prefix + "-1"],
      [4, 2, prefix + "-2"],
    ]) {
      await modal
        .getByRole("button", { name: "Registrar recepción", exact: true })
        .click();
      const receive = page.getByRole("dialog", {
        name: "Registrar recepción",
        exact: true,
      });
      assert.equal(await receive.evaluate((el) => el.matches(":modal")), true);
      await receive
        .getByLabel("Local de destino", { exact: true })
        .selectOption(String(local));
      await receive
        .getByLabel("Comprobante de recepción", { exact: true })
        .fill(reference);
      await receive
        .getByLabel(`Recibir ${prefix}`, { exact: true })
        .fill(String(quantity));
      if (local === 1)
        await page.route(
          `**/api/compras/${orderId}/recepciones`,
          async (route) => {
            const response = await route.fetch();
            assert.equal(response.status(), 201);
            await route.abort();
          },
          { times: 1 },
        );
      await receive
        .getByRole("button", { name: "Confirmar recepción", exact: true })
        .click();
      if (local === 1) {
        await receive
          .getByRole("button", {
            name: "Reintentar misma recepción",
            exact: true,
          })
          .waitFor();
        await receive
          .getByRole("button", {
            name: "Reintentar misma recepción",
            exact: true,
          })
          .click();
      }
      const receipt = page.getByRole("dialog", {
        name: "Detalle de recepción",
        exact: true,
      });
      await receipt
        .getByRole("button", { name: "Vincular factura", exact: true })
        .waitFor();
      assert.match(await receipt.innerText(), new RegExp(reference));
      if (local === 2) {
        await receipt
          .getByRole("button", { name: "Vincular factura", exact: true })
          .click();
        const link = page.getByRole("dialog", {
          name: "Vincular factura",
          exact: true,
        });
        await link
          .getByRole("option", { name: prefix.slice(0, 13), exact: true })
          .waitFor({ state: "attached" });
        await link
          .getByLabel("Factura disponible", { exact: true })
          .selectOption(String(invoice));
        await link
          .getByRole("button", {
            name: "Vincular factura existente",
            exact: true,
          })
          .click();
        await link.waitFor({ state: "hidden" });
        await receipt.getByText(prefix.slice(0, 13), { exact: true }).waitFor();
      }
      await receipt
        .getByRole("button", { name: `Volver a orden ${number}`, exact: true })
        .click();
      modal = page.getByRole("dialog", {
        name: "Detalle de orden de compra",
        exact: true,
      });
      await modal
        .getByRole("button", {
          name: "Imprimir orden / Guardar PDF",
          exact: true,
        })
        .waitFor();
    }
    const [receiptCount] = await db.execute(
      "SELECT COUNT(*) AS total FROM Recepcion_Compra WHERE Id_Orden_Compra=?",
      [orderId],
    );
    assert.equal(receiptCount[0].total, 2);
    assert.match(await modal.innerText(), /Recibida/);
    assert.equal(
      await modal
        .getByRole("button", { name: "Registrar recepción", exact: true })
        .count(),
      0,
    );
    assert.equal(
      await modal
        .getByRole("button", { name: "Editar orden", exact: true })
        .count(),
      0,
    );
    const [balance] = await db.execute(
      "SELECT Monto_total FROM Cuenta_Con_Proveedor WHERE Id_Proveedor=?",
      [supplier],
    );
    assert.equal(balance[0].Monto_total, "100.00");
    await modal
      .getByRole("button", {
        name: "Imprimir orden / Guardar PDF",
        exact: true,
      })
      .click();
    const print = page.getByRole("dialog", {
      name: "Documento de compra",
      exact: true,
    });
    await print
      .getByRole("heading", { name: `Orden de compra ${number}`, exact: true })
      .waitFor();
    await page.pdf({
      path: output + "/orden-compra.pdf",
      preferCSSPageSize: true,
    });
    await page.keyboard.press("Escape");
    await print.waitFor({ state: "hidden" });
    assert.equal(await modal.isVisible(), true);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: output + "/compras-mobile.png" });
    const box = await modal.boundingBox();
    assert.ok(box.x >= 0 && box.x + box.width <= 391);
    await modal
      .getByRole("button", { name: "Cerrar ventana", exact: true })
      .click();
    await modal.waitFor({ state: "hidden" });
    assert.equal(await page.evaluate(() => document.body.style.overflow), "");
    await page.setViewportSize({ width: 1440, height: 1000 });
    console.log(
      "Compras UI OK: orden, dos recepciones parciales por local, factura sin duplicar deuda, impresión y móvil.",
    );
  } finally {
    if (!orderId) {
      const [o] = await db.execute(
        "SELECT Id FROM Orden_Compra WHERE Numero=?",
        [number],
      );
      orderId = o[0]?.Id;
    }
    if (orderId) {
      await db.execute(
        "DELETE FROM Recepcion_Compra_Detalle WHERE Id_Orden_Compra=?",
        [orderId],
      );
      await db.execute("DELETE FROM Recepcion_Compra WHERE Id_Orden_Compra=?", [
        orderId,
      ]);
      await db.execute(
        "DELETE FROM Orden_Compra_Detalle WHERE Id_Orden_Compra=?",
        [orderId],
      );
      await db.execute("DELETE FROM orden_compra_estado WHERE orden_id=?", [
        orderId,
      ]);
      await db.execute("DELETE FROM Orden_Compra WHERE Id=?", [orderId]);
    }
    // Solo eventos de este recorrido: el identificador aleatorio identifica sus productos y comprobantes.
    await db.execute(
      "DELETE FROM auditoria_eventos WHERE modulo='compras' AND (JSON_UNQUOTE(JSON_EXTRACT(detalle,'$.after.input.supplierId'))=? OR JSON_UNQUOTE(JSON_EXTRACT(detalle,'$.after.input.orderId'))=? OR JSON_UNQUOTE(JSON_EXTRACT(detalle,'$.after.input.invoiceId'))=?)",
      [String(supplier ?? 0), String(orderId ?? 0), String(invoice ?? 0)],
    );
    if (product) {
      await db.execute(
        "DELETE FROM auditoria_eventos WHERE modulo='stock' AND JSON_UNQUOTE(JSON_EXTRACT(detalle,'$.after.productId'))=?",
        [String(product)],
      );
      await db.execute("DELETE FROM Stock_Producto WHERE Id_Producto=?", [
        product,
      ]);
      await db.execute("DELETE FROM producto_estado WHERE producto_id=?", [
        product,
      ]);
      await db.execute("DELETE FROM Produto WHERE Id=?", [product]);
    }
    if (brand) await db.execute("DELETE FROM Marca WHERE Id=?", [brand]);
    if (invoice) await db.execute("DELETE FROM Factura WHERE Id=?", [invoice]);
    if (supplier) {
      await db.execute(
        "DELETE FROM Cuenta_Con_Proveedor WHERE Id_Proveedor=?",
        [supplier],
      );
      await db.execute("DELETE FROM proveedor_estado WHERE proveedor_id=?", [
        supplier,
      ]);
      await db.execute("DELETE FROM Proveedor WHERE Id=?", [supplier]);
    }
  }
}
