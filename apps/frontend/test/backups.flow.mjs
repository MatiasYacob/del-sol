// #==========# VENTANAS Y DESCARGA REAL; RESTAURAR SE PRUEBA EN SU BASE AISLADA #==========#
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
export async function backupsFlow({ page, output }) {
  // Cada recorrido abre su sección; el anterior puede haber dejado Ventas visible.
  if (
    !(await page
      .getByRole("button", { name: "Backups y restauración", exact: true })
      .isVisible())
  )
    await page
      .getByRole("button", { name: "Administración", exact: true })
      .click();
  await page
    .getByRole("button", { name: "Backups y restauración", exact: true })
    .click();
  await page.getByRole("button", { name: "Crear copia", exact: true }).click();
  let modal = page.getByRole("dialog", {
    name: "Crear copia de seguridad",
    exact: true,
  });
  await modal
    .getByLabel("Motivo", { exact: true })
    .fill("Respaldo del recorrido de navegador CI");
  await modal
    .getByRole("button", { name: "Crear respaldo", exact: true })
    .click();
  modal = page.getByRole("dialog", {
    name: "Detalle de la tarea",
    exact: true,
  });
  await modal
    .getByText("Completada", { exact: true })
    .waitFor({ timeout: 60000 });
  await page.keyboard.press("Escape");
  await page
    .getByRole("button", { name: "Detalle", exact: true })
    .first()
    .click();
  modal = page.getByRole("dialog", {
    name: "Detalle de la copia",
    exact: true,
  });
  await modal.getByText("Integridad comprobada", { exact: true }).waitFor();
  const pending = page.waitForEvent("download");
  await modal
    .getByRole("button", { name: "Descargar copia", exact: true })
    .click();
  const file = output + "/respaldo-ci.dsbackup";
  await (await pending).saveAs(file);
  const bytes = await readFile(file);
  assert.equal(
    bytes.subarray(0, Buffer.byteLength("DELSOL-BACKUP-1\n")).toString(),
    "DELSOL-BACKUP-1\n",
  );
  await page.keyboard.press("Escape");
  await page
    .getByRole("button", { name: "Programación automática", exact: true })
    .click();
  modal = page.getByRole("dialog", {
    name: "Programación de copias",
    exact: true,
  });
  await modal.getByLabel("Activar copia diaria", { exact: true }).uncheck();
  await modal.getByLabel("Horario de Argentina", { exact: true }).fill("02:00");
  await modal
    .getByLabel("Copias automáticas a conservar", { exact: true })
    .fill("7");
  await modal
    .getByRole("button", { name: "Guardar programación", exact: true })
    .click();
  await page.getByText("Programación guardada.", { exact: true }).waitFor();
  await page
    .getByRole("button", { name: "Importar copia", exact: true })
    .click();
  modal = page.getByRole("dialog", { name: "Importar copia", exact: true });
  await modal.getByLabel("Archivo de copia", { exact: true }).waitFor();
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 390, height: 844 });
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth > innerWidth,
    ),
    false,
  );
  await page.screenshot({
    path: output + "/backups-mobile.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.screenshot({
    path: output + "/backups-desktop.png",
    fullPage: true,
  });
}
