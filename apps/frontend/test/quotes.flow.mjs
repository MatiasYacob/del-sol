// #==========# PRESUPUESTOS REALES SIN RESERVAR STOCK NI CREAR DEUDA #==========#
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
export async function quotesFlow({ page, db, output }) {
  const prefix = "ui_quote_" + randomBytes(4).toString("hex");
  let brand, product, zone, client, quoteId;
  try {
    const [b] = await db.execute(
      "INSERT INTO Marca(`Descripción`) VALUES (?)",
      [prefix],
    );
    brand = b.insertId;
    const [p] = await db.execute(
      "INSERT INTO Produto(`Código`,Nombre,Id_Marca,Precio_Minorista,Precio_Mayorista) VALUES (?,?,?,?,?)",
      [prefix, prefix, brand, "100.25", "80.00"],
    );
    product = p.insertId;
    await db.execute("INSERT INTO producto_estado(producto_id) VALUES (?)", [
      product,
    ]);
    await db.execute(
      "INSERT INTO Stock_Producto(Id_Producto,Stock,Stock_Minimo,Local) VALUES (?,0,0,1)",
      [product],
    );
    const [z] = await db.execute("INSERT INTO Zona(`Descripción`) VALUES (?)", [
      prefix,
    ]);
    zone = z.insertId;
    const [c] = await db.execute(
      "INSERT INTO Cliente(Nombre,`Dirección`,`Teléfono`,Mail,Id_Zona) VALUES (?,?,?,?,?)",
      [prefix, "Dirección de prueba", "Test", "test@demo.invalid", zone],
    );
    client = c.insertId;
    await db.execute(
      "INSERT INTO Cuenta_Cte(ID_Cliente,Saldo) VALUES (?,123.45)",
      [client],
    );
    await page
      .getByRole("button", { name: "Presupuestos", exact: true })
      .click();
    await page
      .getByRole("button", { name: "Nuevo presupuesto", exact: true })
      .click();
    let modal = page.getByRole("dialog", {
      name: "Nuevo presupuesto",
      exact: true,
    });
    await modal.getByLabel("Destinatario", { exact: true }).fill(prefix);
    await modal
      .getByLabel("Fecha del presupuesto", { exact: true })
      .fill("2020-01-01");
    await modal
      .getByLabel("Válido hasta (opcional)", { exact: true })
      .fill("2020-01-02");
    await modal
      .getByLabel("Buscar producto fila 1", { exact: true })
      .fill(prefix);
    await modal
      .getByRole("option", {
        name: `Seleccionar producto ${prefix}`,
        exact: true,
      })
      .click();
    await modal.getByLabel("Cantidad fila 1", { exact: true }).fill("2");
    await modal.getByLabel("Bonificación fila 1", { exact: true }).fill("10");
    await page.route(
      "**/api/presupuestos",
      async (route) => {
        const response = await route.fetch();
        assert.equal(response.status(), 201);
        await route.abort();
      },
      { times: 1 },
    );
    await modal
      .getByRole("button", { name: "Guardar presupuesto", exact: true })
      .click();
    await modal
      .getByRole("button", {
        name: "Reintentar mismo presupuesto",
        exact: true,
      })
      .waitFor();
    await modal
      .getByRole("button", {
        name: "Reintentar mismo presupuesto",
        exact: true,
      })
      .click();
    const detail = page.getByRole("dialog", {
      name: "Detalle de presupuesto",
      exact: true,
    });
    await detail
      .getByRole("button", { name: "Editar presupuesto", exact: true })
      .waitFor();
    assert.match(await detail.innerText(), /Vencido/);
    assert.match(await detail.innerText(), /180,45/);
    const [found] = await db.execute(
      "SELECT Id,Monto_Total FROM Presupuesto WHERE Destinatario=?",
      [prefix],
    );
    assert.equal(found.length, 1);
    quoteId = found[0].Id;
    assert.equal(found[0].Monto_Total, "180.45");
    await db.execute(
      "UPDATE Produto SET Precio_Minorista=999,Nombre=? WHERE Id=?",
      [prefix + " nuevo", product],
    );
    await detail
      .getByRole("button", { name: "Editar presupuesto", exact: true })
      .click();
    modal = page.getByRole("dialog", {
      name: "Editar presupuesto",
      exact: true,
    });
    assert.match(
      await modal
        .getByLabel("Precio unitario fila 1", { exact: true })
        .inputValue(),
      /100,25/,
    );
    await modal.getByLabel("Válido hasta (opcional)", { exact: true }).fill("");
    await modal
      .getByLabel("Observación del presupuesto", { exact: true })
      .fill("Cotización revisada sin cambiar el precio original");
    await modal
      .getByRole("button", { name: "Guardar presupuesto", exact: true })
      .click();
    await modal.waitFor({ state: "hidden" });
    await detail
      .getByText("Cotización revisada sin cambiar el precio original", {
        exact: true,
      })
      .waitFor();
    assert.match(await detail.innerText(), /Vigente/);
    const [price] = await db.execute(
      "SELECT Precio_Unitario,Descripcion FROM Presupuesto_Detalle WHERE Id_Presupuesto=?",
      [quoteId],
    );
    assert.equal(price[0].Precio_Unitario, "100.25");
    assert.equal(price[0].Descripcion, prefix);
    await detail
      .getByRole("button", { name: "Editar presupuesto", exact: true })
      .click();
    modal = page.getByRole("dialog", {
      name: "Editar presupuesto",
      exact: true,
    });
    await modal
      .getByLabel("Modalidad del presupuesto", { exact: true })
      .selectOption("wholesale");
    await modal.getByLabel("Buscar cliente", { exact: true }).fill(prefix);
    await modal
      .getByRole("option", {
        name: `Seleccionar cliente ${prefix}`,
        exact: true,
      })
      .click();
    await modal
      .getByRole("button", { name: "Guardar presupuesto", exact: true })
      .click();
    await modal.waitFor({ state: "hidden" });
    await detail.getByText("Mayorista", { exact: false }).first().waitFor();
    await detail.getByRole("cell", { name: "$ 80,00", exact: true }).waitFor();
    await detail
      .getByRole("button", { name: "Imprimir / Guardar PDF", exact: true })
      .click();
    const print = page.getByRole("dialog", {
      name: "Documento de presupuesto",
      exact: true,
    });
    await print.waitFor();
    assert.equal(await print.evaluate((el) => el.matches(":modal")), true);
    await page.pdf({
      path: output + "/presupuesto.pdf",
      preferCSSPageSize: true,
    });
    await page.keyboard.press("Escape");
    await print.waitFor({ state: "hidden" });
    assert.equal(await detail.isVisible(), true);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: output + "/presupuestos-mobile.png" });
    const box = await detail.boundingBox();
    assert.ok(box.x >= 0 && box.x + box.width <= 391);
    await detail
      .getByRole("button", { name: "Anular presupuesto", exact: true })
      .click();
    const cancel = page.getByRole("dialog", {
      name: "Anular presupuesto",
      exact: true,
    });
    await cancel
      .getByLabel("Motivo de anulación", { exact: true })
      .fill("Prueba de anulación sin efectos");
    await cancel
      .getByRole("button", { name: "Confirmar anulación", exact: true })
      .click();
    await cancel.waitFor({ state: "hidden" });
    await detail
      .getByText("Motivo de anulación: Prueba de anulación sin efectos", {
        exact: true,
      })
      .waitFor();
    assert.equal(
      await detail
        .getByRole("button", { name: "Editar presupuesto", exact: true })
        .count(),
      0,
    );
    const [stock] = await db.execute(
      "SELECT Stock FROM Stock_Producto WHERE Id_Producto=?",
      [product],
    );
    assert.equal(stock[0].Stock, 0);
    const [balance] = await db.execute(
      "SELECT Saldo FROM Cuenta_Cte WHERE ID_Cliente=?",
      [client],
    );
    assert.equal(balance[0].Saldo, "123.45");
    await detail
      .getByRole("button", { name: "Cerrar ventana", exact: true })
      .click();
    await detail.waitFor({ state: "hidden" });
    assert.equal(await page.evaluate(() => document.body.style.overflow), "");
    await page.setViewportSize({ width: 1440, height: 1000 });
    console.log(
      "Presupuestos UI OK: consumidor y mayorista, cotización sin stock, precio conservado, reintento único, edición, vigencia, anulación, PDF y móvil; saldo sin cambios.",
    );
  } finally {
    if (!quoteId) {
      const [found] = await db.execute(
        "SELECT Id FROM Presupuesto WHERE Destinatario=?",
        [prefix],
      );
      quoteId = found[0]?.Id;
    }
    if (quoteId) {
      await db.execute(
        "DELETE FROM auditoria_eventos WHERE modulo='presupuestos' AND registro_id=?",
        [quoteId],
      );
      await db.execute(
        "DELETE FROM Presupuesto_Detalle WHERE Id_Presupuesto=?",
        [quoteId],
      );
      await db.execute(
        "DELETE FROM presupuesto_estado WHERE presupuesto_id=?",
        [quoteId],
      );
      await db.execute("DELETE FROM Presupuesto WHERE Id=?", [quoteId]);
    }
    if (client) {
      await db.execute("DELETE FROM Cuenta_Cte WHERE ID_Cliente=?", [client]);
      await db.execute("DELETE FROM Cliente WHERE id=?", [client]);
    }
    if (zone) await db.execute("DELETE FROM Zona WHERE Id=?", [zone]);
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
