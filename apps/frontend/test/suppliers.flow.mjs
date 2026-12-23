// #==========# RECORRIDO DE PROVEEDORES EN EL MISMO NAVEGADOR DE CI #==========#
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
export async function suppliersFlow({ page, db, output }) {
  const name = "ui_prov_" + randomBytes(4).toString("hex");
  let id;
  try {
    const today = new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Argentina/Buenos_Aires",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
    await page
      .getByRole("button", { name: "Proveedores", exact: true })
      .click();
    await page
      .getByRole("button", { name: "Nuevo proveedor", exact: true })
      .click();
    await page.getByLabel("Razón social", { exact: true }).fill(name);
    await page.getByLabel("Dirección", { exact: true }).fill("Prueba 100");
    await page
      .getByLabel("Contacto", { exact: true })
      .fill("Contacto de prueba");
    await page
      .getByRole("button", { name: "Guardar proveedor", exact: true })
      .click();
    await page
      .getByRole("status")
      .filter({ hasText: `Proveedor ${name} guardado.` })
      .waitFor();
    const [found] = await db.execute(
      "SELECT Id FROM Proveedor WHERE Razon_Social=?",
      [name],
    );
    id = found[0].Id;
    const row = () =>
      page
        .getByRole("row")
        .filter({ has: page.getByRole("rowheader", { name, exact: true }) });
    await row()
      .getByRole("button", { name: "Información ampliada", exact: true })
      .click();
    assert.match(
      await page
        .getByRole("region", { name: "Información ampliada del proveedor" })
        .innerText(),
      /Contacto de prueba/,
    );
    await page
      .getByRole("button", { name: "Cerrar información ampliada", exact: true })
      .click();
    await row()
      .getByRole("button", { name: "Cuenta corriente", exact: true })
      .click();
    const summary = page.locator(".suppliers-account .sales-summary");
    async function invoice(number, amount) {
      await page
        .getByRole("button", { name: "Registrar factura", exact: true })
        .click();
      await page.getByLabel("Número de factura", { exact: true }).fill(number);
      await page.getByLabel("Importe", { exact: true }).fill(amount);
      await page
        .getByLabel("Fecha de emisión o pago", { exact: true })
        .fill("2026-01-01");
      await page
        .getByLabel("Vencimiento de factura", { exact: true })
        .fill("2026-02-01");
      await page
        .getByRole("button", { name: "Confirmar factura", exact: true })
        .click();
      await page
        .getByRole("status")
        .filter({ hasText: "Factura registrada." })
        .waitFor();
      await page
        .getByRole("dialog", { name: "Registrar factura", exact: true })
        .getByRole("button", { name: "Cerrar formulario", exact: true })
        .click();
    }
    await invoice("UI-F1", "100,00");
    await page.waitForFunction(() =>
      document
        .querySelector(".sales-summary")
        ?.textContent.includes("$ 100,00"),
    );
    assert.equal(await summary.locator("dd").first().innerText(), "$ 100,00");
    await page
      .getByRole("button", { name: "Registrar pago", exact: true })
      .click();
    await page.getByLabel("Número de recibo", { exact: true }).fill("100");
    await page.getByLabel("Importe", { exact: true }).fill("40,00");
    await page
      .getByRole("button", { name: "Confirmar pago", exact: true })
      .click();
    await page
      .getByRole("status")
      .filter({ hasText: "Pago registrado." })
      .waitFor();
    await page
      .getByRole("dialog", { name: "Registrar pago", exact: true })
      .getByRole("button", { name: "Cerrar formulario", exact: true })
      .click();
    await page.waitForFunction(
      () =>
        document.querySelector(".sales-summary dd")?.textContent === "$ 60,00",
    );
    await page
      .getByRole("button", { name: "Registrar nota de crédito", exact: true })
      .click();
    await page
      .getByLabel("Número de nota de crédito", { exact: true })
      .fill("UI-N1");
    await page.getByLabel("Importe", { exact: true }).fill("100,00");
    await page
      .getByLabel("Motivo de la nota", { exact: true })
      .fill("Bonificación recibida de prueba");
    await page
      .getByRole("option")
      .filter({ hasText: "UI-F1" })
      .waitFor({ state: "attached" });
    await page
      .getByLabel("Factura relacionada", { exact: true })
      .selectOption({ index: 1 });
    await page.route(
      `**/api/proveedores/${id}/notas-credito`,
      async (route) => {
        const response = await route.fetch();
        assert.equal(response.status(), 201);
        await route.abort();
      },
      { times: 1 },
    );
    await page
      .getByRole("button", { name: "Confirmar nota de crédito", exact: true })
      .click();
    await page
      .getByRole("button", { name: "Reintentar mismo movimiento", exact: true })
      .waitFor();
    await page
      .getByRole("button", { name: "Reintentar mismo movimiento", exact: true })
      .click();
    await page
      .getByRole("status")
      .filter({ hasText: "Nota de crédito registrada." })
      .waitFor();
    await page
      .getByRole("dialog", { name: "Registrar nota de crédito", exact: true })
      .getByRole("button", { name: "Cerrar formulario", exact: true })
      .click();
    await page.waitForFunction(
      () =>
        document.querySelectorAll(".sales-summary dd")[1]?.textContent ===
        "$ 40,00",
    );
    const [notes] = await db.execute(
      "SELECT COUNT(*) AS total FROM Nota_Credito_Proveedor WHERE Id_Proveedor=?",
      [id],
    );
    assert.equal(notes[0].total, 1);
    await page
      .getByRole("button", { name: "Ver aplicaciones UI-N1", exact: true })
      .click();
    const detail = page.getByRole("region", {
      name: "Aplicaciones del comprobante",
    });
    await detail.getByRole("cell", { name: "$ 60,00", exact: true }).waitFor();
    assert.match(await detail.innerText(), /UI-F1/);
    await page
      .getByRole("button", { name: "Cerrar aplicaciones", exact: true })
      .click();
    await invoice("UI-F2", "25,00");
    await page.waitForFunction(
      () =>
        document.querySelectorAll(".sales-summary dd")[1]?.textContent ===
        "$ 15,00",
    );
    await page
      .getByRole("button", { name: "Volver a proveedores", exact: true })
      .click();
    await row().getByRole("button", { name: "Editar", exact: true }).click();
    await page
      .getByRole("button", { name: "Dar de baja proveedor", exact: true })
      .click();
    await page
      .getByRole("alert")
      .filter({ hasText: /saldo a favor/ })
      .waitFor();
    await page.getByRole("button", { name: "Cancelar", exact: true }).click();
    await row()
      .getByRole("button", { name: "Cuenta corriente", exact: true })
      .click();
    await invoice("UI-F3", "15,00");
    await page.waitForFunction(
      () =>
        document.querySelectorAll(".sales-summary dd")[1]?.textContent ===
        "$ 0,00",
    );
    await page
      .getByRole("button", { name: "Volver a proveedores", exact: true })
      .click();
    await row().getByRole("button", { name: "Editar", exact: true }).click();
    await page
      .getByRole("button", { name: "Dar de baja proveedor", exact: true })
      .click();
    await page
      .getByRole("status")
      .filter({ hasText: `Proveedor ${name} guardado.` })
      .waitFor();
    await page
      .getByLabel("Estado del proveedor", { exact: true })
      .selectOption("false");
    await page
      .getByRole("button", { name: "Buscar proveedores", exact: true })
      .click();
    const inactive = page.getByRole("row").filter({ hasText: name });
    await inactive.getByRole("button", { name: "Editar", exact: true }).click();
    await page
      .getByRole("button", { name: "Reactivar proveedor", exact: true })
      .click();
    await page
      .getByRole("status")
      .filter({ hasText: `Proveedor ${name} guardado.` })
      .waitFor();
    await page
      .getByLabel("Estado del proveedor", { exact: true })
      .selectOption("true");
    await page
      .getByRole("button", { name: "Buscar proveedores", exact: true })
      .click();
    await row().waitFor();
    await page.setViewportSize({ width: 390, height: 844 });
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth,
      ),
      false,
    );
    await page.screenshot({
      path: output + "/proveedores-mobile.png",
      fullPage: true,
    });
    await page.setViewportSize({ width: 1440, height: 1000 });
    console.log(
      "Proveedores UI OK: alta, contactos, factura, pago, nota con reintento, saldo a favor, aplicaciones, baja/reactivación y móvil.",
    );
  } finally {
    // Solo las filas de este proveedor, creado por este recorrido.
    if (!id) {
      const [rows] = await db.execute(
        "SELECT Id FROM Proveedor WHERE Razon_Social=?",
        [name],
      );
      id = rows[0]?.Id;
    }
    if (id) {
      await db.execute(
        "DELETE ap FROM Aplicacion_Cuenta_Proveedor ap JOIN Factura f ON f.Id=ap.Id_Factura WHERE f.Id_Proveedor=?",
        [id],
      );
      await db.execute(
        "DELETE FROM Nota_Credito_Proveedor WHERE Id_Proveedor=?",
        [id],
      );
      await db.execute("DELETE FROM Pago_a_Proveedor WHERE Id_Proveedor=?", [
        id,
      ]);
      await db.execute("DELETE FROM Factura WHERE Id_Proveedor=?", [id]);
      await db.execute(
        "DELETE FROM Cuenta_Con_Proveedor WHERE Id_Proveedor=?",
        [id],
      );
      await db.execute("DELETE FROM proveedor_estado WHERE proveedor_id=?", [
        id,
      ]);
      await db.execute("DELETE FROM Proveedor WHERE Id=?", [id]);
    }
  }
}
