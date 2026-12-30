// #==========# IMPRESIÓN REAL EN CI CON UN TURNO Y PAGOS PROPIOS DE LA PRUEBA #==========#
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";

export async function cashDocumentsFlow({ page, db, output, user }) {
  const prefix = "print_" + randomBytes(4).toString("hex"),
    origin = new URL(page.url()).origin,
    payments = [];
  let zone, client, account, till;
  try {
    const [z] = await db.execute("INSERT INTO Zona(`Descripción`) VALUES (?)", [
      prefix,
    ]);
    zone = z.insertId;
    const [cl] = await db.execute(
      "INSERT INTO Cliente(Nombre,`Dirección`,`Teléfono`,Mail,Id_Zona,Estado) VALUES (?,'Prueba','123','test@example.invalid',?,1)",
      [prefix, zone],
    );
    client = cl.insertId;
    const [a] = await db.execute(
      "INSERT INTO Cuenta_Cte(ID_Cliente,Saldo) VALUES (?,0)",
      [client],
    );
    account = a.insertId;
    const [t] = await db.execute(
      "INSERT INTO Caja_Turno(Local,Id_Usuario,Fecha_Apertura,Fondo_Inicial,Observacion,Request_Id) VALUES (3,?,'2026-12-01 10:00:00.000','100.00',?,?)",
      [user, "Apertura de prueba de impresión", randomUUID()],
    );
    till = t.insertId;
    for (let i = 0; i < 13; i++) {
      const amount = i === 12 ? "0.30" : "0.10";
      const [p] = await db.execute(
        "INSERT INTO Pago_Cte(ID_Cliente,ID_Cuenta_Cte,Monto,Id_Usuario) VALUES (?,?,?,?)",
        [client, account, amount, user],
      );
      payments.push(p.insertId);
      await db.execute(
        "INSERT INTO Movimiento_Caja(Id_Caja_Turno,Id_Usuario,Fecha,Tipo,Medio_Pago,Monto,Id_Pago_Cte,Clave_Operacion,Motivo) VALUES (?,?,'2026-12-01 12:00:00.000',?,?,?,?,?,?)",
        [
          till,
          user,
          i === 12 ? "egreso" : "ingreso",
          i % 2 ? "tarjeta" : "efectivo",
          amount,
          p.insertId,
          prefix + i,
          `Movimiento de impresión ${i + 1}: detalle conservado para revisar todas las filas del turno.`,
        ],
      );
    }
    const operations = page.getByRole("button", {
      name: "Operaciones",
      exact: true,
    });
    if ((await operations.getAttribute("aria-expanded")) !== "true")
      await operations.click();
    await page.getByRole("button", { name: "Caja", exact: true }).click();
    await page
      .getByRole("button", { name: `Ver caja ${till}`, exact: true })
      .click();
    const detail = page.getByRole("dialog", {
      name: `Detalle de caja ${till}`,
      exact: true,
    });
    await detail
      .getByRole("button", { name: "Imprimir arqueo", exact: true })
      .waitFor();
    assert.equal(
      await detail.locator("table").last().locator("tbody tr").count(),
      10,
    );
    async function document(label, closed, suffix) {
      const before = JSON.stringify(
        (await db.execute("SELECT * FROM Caja_Turno WHERE Id=?", [till]))[0],
      );
      await detail.getByRole("button", { name: label, exact: true }).click();
      const modal = page.getByRole("dialog", {
        name: `Comprobante de caja ${till}`,
        exact: true,
      });
      await modal
        .getByRole("heading", {
          name: closed ? "Cierre de caja" : "Arqueo de caja",
          exact: true,
        })
        .waitFor();
      await modal
        .getByText(
          closed ? "DEFINITIVO · CAJA CERRADA" : "PROVISORIO · CAJA ABIERTA",
          { exact: true },
        )
        .waitFor();
      assert.equal(
        await modal.locator(".cash-receipt-movements tbody tr").count(),
        13,
      );
      await modal
        .getByText("Movimientos del turno (13)", { exact: true })
        .waitFor();
      await page.evaluate(() => {
        window.__cashPrintCalls = 0;
        window.print = () => {
          window.__cashPrintCalls++;
        };
      });
      await modal
        .getByRole("button", { name: "Imprimir / Guardar PDF", exact: true })
        .click();
      assert.equal(await page.evaluate(() => window.__cashPrintCalls), 1);
      await page.screenshot({
        path: output + `/caja-${suffix}-desktop.png`,
        fullPage: true,
      });
      await page.setViewportSize({ width: 390, height: 844 });
      assert.equal(
        await modal.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
        true,
      );
      await page.screenshot({
        path: output + `/caja-${suffix}-mobile.png`,
        fullPage: true,
      });
      await page.setViewportSize({ width: 1440, height: 1000 });
      await page.emulateMedia({ media: "print" });
      assert.equal(await page.locator(".app-shell").isVisible(), false);
      assert.equal(
        await modal
          .locator(".cash-receipt-movements")
          .evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
        true,
      );
      const pdf = await page.pdf({
        path: output + `/caja-${suffix}.pdf`,
        preferCSSPageSize: true,
        printBackground: true,
      });
      assert.ok(
        (pdf.toString("latin1").match(/\/Type\s*\/Page\b/g) ?? []).length >= 2,
        "El comprobante completo ocupa varias páginas",
      );
      await page.emulateMedia({ media: "screen" });
      await modal
        .getByRole("button", { name: "Cerrar comprobante", exact: true })
        .click();
      assert.equal(await detail.isVisible(), true);
      assert.equal(
        JSON.stringify(
          (await db.execute("SELECT * FROM Caja_Turno WHERE Id=?", [till]))[0],
        ),
        before,
      );
    }
    await document("Imprimir arqueo", false, "arqueo");
    await detail
      .getByRole("button", { name: "Cerrar caja", exact: true })
      .click();
    const closing = page.getByRole("dialog", {
      name: `Cerrar caja ${till}`,
      exact: true,
    });
    await closing
      .getByLabel("Efectivo contado", { exact: true })
      .fill("100,25");
    await closing
      .getByLabel("Observación del cierre", { exact: true })
      .fill("Recuento final de prueba");
    await closing
      .getByRole("button", { name: "Confirmar cierre de caja", exact: true })
      .click();
    await detail
      .getByRole("button", { name: "Ver comprobante de cierre", exact: true })
      .waitFor();
    await document("Ver comprobante de cierre", true, "cierre");
    const doc = await (
      await page.request.get(`${origin}/api/caja/${till}/comprobante`)
    ).json();
    assert.equal(doc.difference, "-0.05");
    assert.equal(doc.summary.expectedCash, "100.30");
    assert.equal(doc.declared, "100.25");
    await detail
      .getByRole("button", { name: "Cerrar ventana", exact: true })
      .click();
    await page
      .getByRole("button", { name: `Ver caja ${till}`, exact: true })
      .click();
    await detail
      .getByRole("button", { name: "Ver / imprimir cierre", exact: true })
      .waitFor();
    await detail
      .getByRole("button", { name: "Cerrar ventana", exact: true })
      .click();
  } finally {
    await page.emulateMedia({ media: "screen" }).catch(() => {});
    if (till) {
      await db.execute(
        "DELETE FROM auditoria_eventos WHERE modulo='caja' AND registro_id=?",
        [till],
      );
      await db.execute("DELETE FROM Movimiento_Caja WHERE Id_Caja_Turno=?", [
        till,
      ]);
      await db.execute("DELETE FROM Caja_Turno WHERE Id=?", [till]);
    }
    for (const id of payments)
      await db.execute("DELETE FROM Pago_Cte WHERE Id=?", [id]);
    if (account)
      await db.execute("DELETE FROM Cuenta_Cte WHERE Id=?", [account]);
    if (client) await db.execute("DELETE FROM Cliente WHERE id=?", [client]);
    if (zone) await db.execute("DELETE FROM Zona WHERE Id=?", [zone]);
  }
}
