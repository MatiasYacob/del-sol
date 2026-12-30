// #==========# ÚLTIMO PASO DEL RECORRIDO: EL CAMBIO REVOCA LA SESIÓN DE PRUEBA #==========#
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";

export async function changePasswordFlow({ page, output, username, password }) {
  const next = randomBytes(20).toString("hex"),
    origin = new URL(page.url()).origin;
  await page.setViewportSize({ width: 1440, height: 1000 });
  const open = () =>
    page
      .getByRole("button", { name: "Cambiar mi contraseña", exact: true })
      .click();
  await open();
  let modal = page.getByRole("dialog", {
    name: "Cambiar mi contraseña",
    exact: true,
  });
  await modal.getByLabel("Contraseña actual", { exact: true }).waitFor();
  await page.screenshot({
    path: output + "/contraseña-propia-desktop.png",
    fullPage: true,
  });
  await modal.getByRole("button", { name: "Cancelar", exact: true }).click();
  assert.equal(await page.getByRole("dialog").count(), 0);
  assert.equal(
    await page
      .getByRole("button", { name: "Cambiar mi contraseña", exact: true })
      .evaluate((e) => e === document.activeElement),
    true,
  );

  const second = await page.context().browser().newContext();
  try {
    const login = await second.request.post(origin + "/api/auth/login", {
      headers: { Origin: origin },
      data: { username, password },
    });
    assert.equal(login.status(), 200);
    assert.equal(
      (await second.request.get(origin + "/api/auth/me")).status(),
      200,
    );
    await page.setViewportSize({ width: 390, height: 844 });
    await open();
    modal = page.getByRole("dialog", {
      name: "Cambiar mi contraseña",
      exact: true,
    });
    await modal.getByLabel("Contraseña actual", { exact: true }).waitFor();
    assert.equal(
      await modal.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
      true,
    );
    await page.screenshot({
      path: output + "/contraseña-propia-mobile.png",
      fullPage: true,
    });
    await modal
      .getByLabel("Contraseña actual", { exact: true })
      .fill("incorrecta");
    await modal.getByLabel("Nueva contraseña", { exact: true }).fill(next);
    await modal
      .getByLabel("Confirmar nueva contraseña", { exact: true })
      .fill(next + "diferente");
    await modal
      .getByRole("button", { name: "Guardar contraseña", exact: true })
      .click();
    await modal
      .getByRole("alert")
      .filter({ hasText: "Las contraseñas nuevas no coinciden." })
      .waitFor();
    await modal
      .getByLabel("Confirmar nueva contraseña", { exact: true })
      .fill(next);
    await modal
      .getByRole("button", { name: "Guardar contraseña", exact: true })
      .click();
    await modal
      .getByRole("alert")
      .filter({ hasText: "La contraseña actual no es correcta." })
      .waitFor();
    assert.equal(
      (await page.request.get(origin + "/api/auth/me")).status(),
      200,
    );
    await modal.getByLabel("Contraseña actual", { exact: true }).fill(password);
    await modal
      .getByRole("button", { name: "Guardar contraseña", exact: true })
      .click();
    await page
      .getByRole("heading", { name: "Iniciar sesión", exact: true })
      .waitFor();
    await page
      .getByRole("status")
      .filter({ hasText: "Contraseña actualizada." })
      .waitFor();
    assert.equal(
      (await second.request.get(origin + "/api/auth/me")).status(),
      401,
    );
    assert.equal(
      (await page.request.get(origin + "/api/auth/me")).status(),
      401,
    );
    await page.getByLabel("Usuario", { exact: true }).fill(username);
    await page.getByLabel("Contraseña", { exact: true }).fill(password);
    await page.getByRole("button", { name: "Ingresar", exact: true }).click();
    await page
      .getByRole("alert")
      .filter({ hasText: "Usuario o contraseña incorrectos." })
      .waitFor();
    await page.getByLabel("Contraseña", { exact: true }).fill(next);
    await page.getByRole("button", { name: "Ingresar", exact: true }).click();
    await page
      .getByRole("button", { name: "Cambiar mi contraseña", exact: true })
      .waitFor();
    assert.equal(await page.getByRole("dialog").count(), 0);
    await page.setViewportSize({ width: 1440, height: 1000 });
    console.log(
      "Cambio propio: ventana, móvil, validaciones, cierre de todas las sesiones y nuevo login preparados para CI.",
    );
  } finally {
    await second.close();
  }
}
