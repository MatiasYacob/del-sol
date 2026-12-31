import { quotesFlow } from "./quotes.flow.mjs";
import { retailCorrectionsFlow } from "./retail-corrections.flow.mjs";
import { reportsFlow } from "./reports.flow.mjs";
import { backupsFlow } from "./backups.flow.mjs";
import { changePasswordFlow } from "./change-password.flow.mjs";
import { cashDocumentsFlow } from "./cash-documents.flow.mjs";
import { purchasesFlow } from "./purchases.flow.mjs";
import { mysqlSecurity } from "../../backend/scripts/mysql-security.mjs";
import { suppliersFlow } from "./suppliers.flow.mjs";
// #==========# RECORRIDO REAL PORTABLE PARA DESARROLLO Y GITHUB ACTIONS #==========#
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import "../../backend/test/test-env.mjs";
import mysql from "mysql2/promise";
import * as argon2 from "argon2";
import { NestFactory } from "@nestjs/core";
import { ConfigService } from "@nestjs/config";
import { createServer } from "vite";
import { AppModule } from "../../backend/dist/app.module.js";
// Cambia un ajuste global: usar únicamente una base desechable.
if (
  !/^(del_sol_ci_browser|del_sol_stock_test_[a-f0-9]{12})$/.test(
    process.env.DB_NAME || "",
  )
)
  throw Error(
    "El recorrido de navegador requiere una base aislada de pruebas.",
  );
const root = fileURLToPath(new URL("../../../", import.meta.url));
const frontend = fileURLToPath(new URL("../", import.meta.url));
const output = resolve(root, "test-results/browser");
await mkdir(output, { recursive: true });
const prefix = "ui_s_" + randomBytes(4).toString("hex"),
  password = randomBytes(20).toString("hex");
const db = await mysql.createConnection({
  ...mysqlSecurity(),
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
});
let app, vite, browser, page, user, employee, brand, product, zone, client;
try {
  const [roles] = await db.query(
    "SELECT Id FROM Rol WHERE `Descripción`='Administrador del sistema'",
  );
  const [e] = await db.execute(
    "INSERT INTO Empleado(Nombre,Apellido) VALUES (?,?)",
    [prefix, "UI"],
  );
  employee = e.insertId;
  const [u] = await db.execute(
    "INSERT INTO Usuario(Nombre,`Contraseña`,Id_empleado,Id_Rol) VALUES (?,?,?,?)",
    [prefix, await argon2.hash(password), employee, roles[0].Id],
  );
  user = u.insertId;
  await db.execute("INSERT INTO usuario_seguridad(usuario_id) VALUES (?)", [
    user,
  ]);
  const [b] = await db.execute("INSERT INTO Marca(`Descripción`) VALUES (?)", [
    prefix,
  ]);
  brand = b.insertId;
  const [p] = await db.execute(
    "INSERT INTO Produto(`Código`,Nombre,Id_Marca,Precio_Mayorista) VALUES (?,?,?,?)",
    [prefix, prefix, brand, "100.25"],
  );
  product = p.insertId;
  await db.execute("UPDATE Produto SET Precio_Minorista=? WHERE Id=?", [
    "120.35",
    product,
  ]);
  await db.execute("INSERT INTO producto_estado(producto_id) VALUES (?)", [
    product,
  ]);
  for (const local of [1, 2, 3])
    await db.execute(
      "INSERT INTO Stock_Producto(Id_Producto,Stock,Stock_Minimo,Local) VALUES (?,10,0,?)",
      [product, local],
    );
  app = await NestFactory.create(AppModule, { logger: false });
  const origin = "http://127.0.0.1:5197";
  app.get(ConfigService).set("FRONTEND_ORIGIN", origin);
  app.setGlobalPrefix("api");
  await app.listen(0, "127.0.0.1");
  vite = await createServer({
    root: frontend,
    server: {
      host: "127.0.0.1",
      port: 5197,
      strictPort: true,
      proxy: { "/api": await app.getUrl() },
    },
  });
  await vite.listen();
  browser = await chromium.launch({ headless: true });
  page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(origin);
  await page.getByLabel("Usuario", { exact: true }).fill(prefix);
  await page.getByLabel("Contraseña", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Ingresar", exact: true }).click();
  await page.getByRole("button", { name: "Ventas", exact: true }).waitFor();
  await page
    .getByRole("button", { name: "Administración", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Control de stock", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Desactivar control de stock", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Activar control de stock", exact: true })
    .waitFor();
  await page
    .getByRole("status")
    .filter({ hasText: /Control de stock desactivado/ })
    .first()
    .waitFor();

  await page.getByRole("button", { name: "Operaciones", exact: true }).click();
  await page.getByRole("button", { name: "Ventas", exact: true }).click();
  assert.equal(
    await page
      .getByText("Control de stock desactivado.", { exact: true })
      .count(),
    0,
  );
  await page
    .getByRole("button", { name: "Administración", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Control de stock", exact: true })
    .click();
  await page.getByText("Estado actual: Desactivado", { exact: true }).waitFor();
  await page
    .getByRole("button", { name: "Activar control de stock", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Desactivar control de stock", exact: true })
    .waitFor();
  await page.getByRole("button", { name: "Operaciones", exact: true }).click();

  const session = await (
    await page.request.get(origin + "/api/auth/me")
  ).json();
  const headers = { Origin: origin, "X-CSRF-Token": session.csrfToken };
  const post = async (path, data) => {
    const r = await page.request.post(origin + "/api" + path, {
      headers,
      data,
    });
    assert.equal(r.status(), 201, await r.text());
    return r.json();
  };

  zone = (await post("/zonas", { description: prefix })).id;
  client = (
    await post("/clientes", {
      name: prefix,
      address: "Test 100",
      phone: "DEMO",
      email: "test@demo.invalid",
      zoneId: zone,
    })
  ).id;
  await post(`/clientes/${client}/saldo-inicial`, {
    amount: "1000.00",
    reason: prefix,
    requestId: randomUUID(),
  });
  await db.execute(
    "UPDATE auditoria_eventos SET fecha_ms=? WHERE actor_id=? AND accion='saldo_inicial'",
    [Date.now() - 45 * 86400000, user],
  );

  await page.getByRole("button", { name: "Caja", exact: true }).click();
  await page.getByRole("button", { name: "Abrir caja", exact: true }).click();
  await page.getByLabel("Fondo inicial", { exact: true }).fill("1000,00");
  await page
    .getByRole("dialog", { name: "Abrir caja", exact: true })
    .getByRole("button", { name: "Abrir caja", exact: true })
    .click();
  await page
    .getByRole("dialog")
    .getByRole("status")
    .filter({ hasText: /Caja .* abierta/ })
    .waitFor();
  const fixtureTill = (
    await (
      await page.request.get(origin + "/api/caja/propias?state=open")
    ).json()
  ).items[0];
  await page
    .getByRole("dialog", {
      name: `Detalle de caja ${fixtureTill.id}`,
      exact: true,
    })
    .getByRole("button", { name: "Cerrar ventana", exact: true })
    .click();
  await page.getByRole("button", { name: "Ventas", exact: true }).click();
  await page
    .getByRole("button", { name: "Nueva venta minorista", exact: true })
    .click();
  let retailPosts = 0;
  page.on("request", (request) => {
    if (
      request.method() === "POST" &&
      new URL(request.url()).pathname === "/api/ventas-minoristas"
    )
      retailPosts++;
  });
  await page
    .getByRole("button", { name: "Confirmar venta minorista", exact: true })
    .click();
  await page.locator(".invoice-validation").waitFor();
  assert.match(
    await page.locator(".invoice-validation").innerText(),
    /Seleccioná una caja abierta/,
  );
  assert.equal(retailPosts, 0);
  await page
    .getByLabel("Caja para cobros o reintegros", { exact: true })
    .selectOption(String(fixtureTill.id));

  await page.getByLabel("Buscar producto fila 1", { exact: true }).fill(prefix);
  await page
    .getByRole("option", {
      name: `Seleccionar producto ${prefix}`,
      exact: true,
    })
    .waitFor();
  await page
    .getByLabel("Buscar producto fila 1", { exact: true })
    .press("Enter");
  await page.getByLabel("Cantidad fila 1", { exact: true }).fill("2");
  await page.getByLabel("Bonificación fila 1", { exact: true }).fill("10");
  assert.equal(
    await page.getByLabel("Código fila 1", { exact: true }).inputValue(),
    prefix,
  );
  assert.equal(
    await page
      .getByLabel("Precio unitario fila 1", { exact: true })
      .evaluate((e) => e.readOnly),
    true,
  );
  assert.equal(
    await page.getByLabel("Subtotal fila 1", { exact: true }).innerText(),
    "$ 216,63",
  );
  await page.getByLabel("Cantidad fila 1", { exact: true }).fill("1.5");
  await page
    .getByRole("button", { name: "Confirmar venta minorista", exact: true })
    .click();
  assert.match(
    await page.locator(".invoice-validation").innerText(),
    /Cantidad entera/,
  );
  assert.equal(retailPosts, 0);
  await page.getByLabel("Cantidad fila 1", { exact: true }).fill("2");
  await page.getByLabel("Bonificación fila 1", { exact: true }).fill("100");
  await page
    .getByRole("button", { name: "Confirmar venta minorista", exact: true })
    .click();
  assert.match(
    await page.locator(".invoice-validation").innerText(),
    /Bonificación entre/,
  );
  assert.equal(retailPosts, 0);
  await page.getByLabel("Bonificación fila 1", { exact: true }).fill("10");
  await page
    .getByRole("button", { name: "Agregar línea de producto", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Confirmar venta minorista", exact: true })
    .click();
  assert.match(await page.locator(".invoice-validation").innerText(), /Fila 2/);
  assert.equal(retailPosts, 0);
  await page.getByLabel("Buscar producto fila 2", { exact: true }).fill(prefix);
  await page
    .getByRole("option", {
      name: `Seleccionar producto ${prefix}`,
      exact: true,
    })
    .waitFor();
  assert.equal(
    await page
      .getByRole("option", {
        name: `Seleccionar producto ${prefix}`,
        exact: true,
      })
      .isDisabled(),
    true,
  );
  await page
    .getByRole("button", { name: "Quitar fila 2", exact: true })
    .click();
  await page
    .getByLabel("Buscar producto fila 2", { exact: true })
    .waitFor({ state: "detached" });
  assert.equal(
    await page.getByLabel("Cantidad fila 1", { exact: true }).inputValue(),
    "2",
  );
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.evaluate(
    () =>
      new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve)),
      ),
  );
  await page.screenshot({
    path: output + "/ventas-grilla-minorista.png",
    fullPage: true,
  });
  await page.getByLabel("Importe de cobro 1", { exact: true }).fill("100,00");
  await page
    .getByRole("button", { name: "Agregar otro medio de cobro", exact: true })
    .click();
  await page.getByLabel("Importe de cobro 2", { exact: true }).fill("116,63");
  await page.getByLabel("Importe de cobro 2", { exact: true }).fill("1,00");
  await page
    .getByRole("button", { name: "Confirmar venta minorista", exact: true })
    .click();
  await page.waitForFunction(() =>
    document
      .querySelector(".invoice-validation")
      ?.textContent.includes("deben cubrir exactamente"),
  );
  assert.match(
    await page.locator(".invoice-validation").innerText(),
    /deben cubrir exactamente/,
  );
  assert.equal(retailPosts, 0);
  await page.getByLabel("Importe de cobro 2", { exact: true }).fill("116,63");
  await page.route(
    "**/api/ventas-minoristas",
    async (route) => {
      if (route.request().method() === "POST") {
        const response = await route.fetch();
        assert.equal(response.status(), 201);
        await route.abort();
      } else await route.continue();
    },
    { times: 1 },
  );
  await page
    .getByRole("button", { name: "Confirmar venta minorista", exact: true })
    .click();
  await page
    .getByRole("button", {
      name: "Reintentar misma venta minorista",
      exact: true,
    })
    .waitFor();
  await page
    .getByRole("button", {
      name: "Reintentar misma venta minorista",
      exact: true,
    })
    .click();
  await page
    .getByRole("status")
    .filter({ hasText: /Venta minorista .* registrada/ })
    .waitFor();
  await page.waitForFunction(() => {
    const el = document.querySelector(".invoice-success");
    if (!el) return false;
    const r = el.getBoundingClientRect();
    return r.top >= 0 && r.bottom <= innerHeight;
  });
  assert.equal(
    await page
      .getByRole("button", { name: "Ver remito", exact: true })
      .isVisible(),
    true,
  );
  await page.getByRole("button", { name: "Ver remito", exact: true }).click();
  await page.getByRole("dialog", { name: "Documento de venta" }).waitFor();
  assert.match(await page.getByRole("dialog").innerText(), /Remito minorista/);
  assert.equal(
    await page
      .getByRole("button", { name: "Imprimir \/ Guardar PDF", exact: true })
      .isVisible(),
    true,
  );
  await page
    .getByRole("button", { name: "Cerrar documento", exact: true })
    .click();
  await page.screenshot({
    path: output + "/confirmacion-venta-minorista.png",
    fullPage: true,
  });
  await page
    .getByLabel("Buscar producto fila 1", { exact: true })
    .pressSequentially("siguiente", { delay: 25 });
  await page.evaluate(
    () =>
      new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve)),
      ),
  );
  assert.equal(
    await page
      .getByLabel("Buscar producto fila 1", { exact: true })
      .inputValue(),
    "siguiente",
  );
  assert.equal(
    await page
      .getByLabel("Buscar producto fila 1", { exact: true })
      .evaluate((el) => document.activeElement === el),
    true,
  );
  await page.getByLabel("Buscar producto fila 1", { exact: true }).fill("");
  const listing = await (
    await page.request.get(origin + `/api/ventas-minoristas?user=${user}`)
  ).json();
  assert.equal(listing.total, 1);
  const retail = listing.items[0];
  assert.equal(retail.amount, "216.63");
  await page
    .getByRole("button", { name: "Historial de remitos", exact: true })
    .click();
  await page
    .getByLabel("Tipo de historial", { exact: true })
    .selectOption("retail");
  await page
    .getByLabel("Usuario del filtro", { exact: true })
    .selectOption(String(user));
  await page
    .getByLabel("Buscar", { exact: true })
    .fill(retail.remittanceNumber);
  await page
    .getByRole("button", { name: "Aplicar filtros", exact: true })
    .click();
  const row = page.getByRole("row").filter({
    has: page.getByRole("button", {
      name: `Devolver venta ${retail.id}`,
      exact: true,
    }),
  });
  await row
    .getByRole("button", { name: "Imprimir remito", exact: true })
    .click();
  await page.getByRole("dialog", { name: "Documento de venta" }).waitFor();
  assert.equal(
    await page
      .getByRole("heading", {
        name: `Remito minorista ${retail.remittanceNumber}`,
        exact: true,
      })
      .count(),
    1,
  );
  const pdf = await page.pdf({
    path: output + "/venta-minorista-verificacion.pdf",
    format: "A4",
    printBackground: true,
  });
  assert.equal(pdf.subarray(0, 4).toString(), "%PDF");
  await page
    .getByRole("button", { name: "Cerrar documento", exact: true })
    .click();
  await page
    .getByRole("button", { name: `Devolver venta ${retail.id}`, exact: true })
    .click();
  await page.getByLabel(`Devolver ${prefix}`, { exact: true }).waitFor();
  await page
    .getByLabel("Número de remito o venta", { exact: true })
    .fill(retail.remittanceNumber);
  await page
    .getByRole("button", { name: "Cargar venta original", exact: true })
    .click();
  await page.getByLabel(`Devolver ${prefix}`, { exact: true }).fill("1");
  await page
    .getByLabel("Motivo de la devolución", { exact: true })
    .fill("UI: devolución parcial");
  await page
    .getByLabel("Caja para cobros o reintegros", { exact: true })
    .selectOption(String(fixtureTill.id));
  await page.route(
    "**/api/notas-credito",
    async (route) => {
      if (route.request().method() === "POST") {
        const response = await route.fetch();
        assert.equal(response.status(), 201);
        await route.abort();
      } else await route.continue();
    },
    { times: 1 },
  );
  await page
    .getByRole("button", {
      name: "Confirmar devolución y nota de crédito",
      exact: true,
    })
    .click();
  await page
    .getByRole("button", { name: "Reintentar misma devolución", exact: true })
    .waitFor();
  await page
    .getByRole("button", { name: "Reintentar misma devolución", exact: true })
    .click();
  await page
    .getByRole("status")
    .filter({ hasText: /Nota de crédito .* registrada/ })
    .waitFor();
  const notes = await (
    await page.request.get(origin + `/api/notas-credito?user=${user}`)
  ).json();
  assert.equal(notes.total, 1);
  assert.equal(notes.items[0].amount, "108.31");
  const [stock] = await db.execute(
    "SELECT Stock FROM Stock_Producto WHERE Id_Producto=? AND Local=1",
    [product],
  );
  assert.equal(stock[0].Stock, 9);
  await page.getByRole("button", { name: "Caja", exact: true }).click();
  await page
    .getByRole("button", { name: `Ver caja ${fixtureTill.id}`, exact: true })
    .click();
  await page.getByRole("button", { name: "Cerrar caja", exact: true }).click();
  await page.getByLabel("Efectivo contado", { exact: true }).fill("991,69");
  await page
    .getByRole("button", { name: "Confirmar cierre de caja", exact: true })
    .click();
  await page
    .getByRole("dialog")
    .getByRole("status")
    .filter({ hasText: /cerrada.*conservado/ })
    .waitFor();
  const closed = await (
    await page.request.get(origin + `/api/caja/${fixtureTill.id}`)
  ).json();
  assert.equal(closed.difference, "0.00");
  await page
    .getByRole("dialog", {
      name: `Detalle de caja ${fixtureTill.id}`,
      exact: true,
    })
    .getByRole("button", { name: "Cerrar ventana", exact: true })
    .click();
  await page.getByRole("button", { name: "Abrir caja", exact: true }).click();
  await page.getByLabel("Fondo inicial", { exact: true }).fill("991,69");
  await page
    .getByRole("dialog", { name: "Abrir caja", exact: true })
    .getByRole("button", { name: "Abrir caja", exact: true })
    .click();
  await page
    .getByRole("dialog")
    .getByRole("status")
    .filter({ hasText: /Caja .* abierta/ })
    .waitFor();
  const nextTill = (
    await (
      await page.request.get(origin + "/api/caja/propias?state=open")
    ).json()
  ).items[0];
  await page
    .getByRole("dialog", {
      name: `Detalle de caja ${nextTill.id}`,
      exact: true,
    })
    .getByRole("button", { name: "Cerrar ventana", exact: true })
    .click();
  await page.getByRole("button", { name: "Ventas", exact: true }).click();
  await page
    .getByRole("button", { name: "Nueva venta mayorista", exact: true })
    .click();

  await page.getByLabel("Buscar cliente", { exact: true }).fill(prefix);
  await page
    .getByRole("option", { name: `Seleccionar cliente ${prefix}`, exact: true })
    .click();
  await page.getByLabel("Buscar producto fila 1", { exact: true }).fill(prefix);
  await page
    .getByRole("option", {
      name: `Seleccionar producto ${prefix}`,
      exact: true,
    })
    .click();
  await page.getByLabel("Cantidad fila 1", { exact: true }).fill("2");
  await page.getByLabel("Bonificación fila 1", { exact: true }).fill("5");
  assert.equal(
    await page.getByLabel("Subtotal fila 1", { exact: true }).innerText(),
    "$ 190,47",
  );
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.evaluate(
    () =>
      new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve)),
      ),
  );
  await page.screenshot({
    path: output + "/ventas-grilla-mayorista.png",
    fullPage: true,
  });
  await page
    .getByLabel("Cobrar el total al confirmar", { exact: true })
    .check();
  await page
    .getByLabel("Caja para cobros o reintegros", { exact: true })
    .selectOption(String(nextTill.id));
  await page
    .getByLabel("Medio del cobro mayorista", { exact: true })
    .selectOption("transferencia");
  await page
    .getByRole("button", { name: "Confirmar venta y cobro", exact: true })
    .click();
  await page
    .getByRole("status")
    .filter({ hasText: /registrado por.*190,47/ })
    .waitFor();
  await page.waitForFunction(() => {
    const el = document.querySelector(".invoice-success");
    if (!el) return false;
    const r = el.getBoundingClientRect();
    return r.top >= 0 && r.bottom <= innerHeight;
  });
  assert.equal(
    await page
      .locator(".invoice-confirmation-feedback")
      .evaluate((el) => document.activeElement === el),
    true,
  );
  await page.getByRole("button", { name: "Ver remito", exact: true }).click();
  await page.getByRole("dialog", { name: "Documento de venta" }).waitFor();
  assert.match(await page.getByRole("dialog").innerText(), /Remito/);
  assert.equal(
    await page
      .getByRole("button", { name: "Imprimir / Guardar PDF", exact: true })
      .isVisible(),
    true,
  );
  await page
    .getByRole("button", { name: "Cerrar documento", exact: true })
    .click();
  await page
    .getByLabel("Buscar producto fila 1", { exact: true })
    .pressSequentially("siguiente", { delay: 25 });
  assert.equal(
    await page
      .getByLabel("Buscar producto fila 1", { exact: true })
      .evaluate((el) => document.activeElement === el),
    true,
  );
  await page.screenshot({
    path: output + "/confirmacion-venta-mayorista.png",
    fullPage: true,
  });

  const debt = await (
    await page.request.get(origin + `/api/clientes/${client}`)
  ).json();
  assert.equal(debt.balance, "1000.00");
  assert.equal(debt.overdueBalance, "809.53");
  assert.equal(debt.nextDueAmount, "190.47");
  assert.deepEqual(
    (
      await (
        await page.request.get(origin + `/api/caja/${fixtureTill.id}`)
      ).json()
    ).summary,
    closed.summary,
  );
  await page
    .getByRole("button", { name: "Historial de remitos", exact: true })
    .click();
  await page
    .getByRole("heading", { name: "Historial de remitos", exact: true })
    .waitFor();
  assert.equal(
    await page
      .getByRole("heading", { name: "Nueva venta mayorista", exact: true })
      .count(),
    0,
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.evaluate(
    () =>
      new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve)),
      ),
  );
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth > innerWidth,
    ),
    false,
  );
  await page.screenshot({
    path: output + "/ventas-completas-mobile.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page
    .getByRole("button", { name: "Nueva venta minorista", exact: true })
    .click();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.evaluate(
    () =>
      new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve)),
      ),
  );
  await page.screenshot({
    path: output + "/ventas-minoristas-desktop.png",
    fullPage: true,
  });
  await suppliersFlow({ page, db, output });
  await purchasesFlow({ page, db, output });
  await quotesFlow({ page, db, output });
  await reportsFlow({ page, db, output });
  await retailCorrectionsFlow({ page, db, output });
  await backupsFlow({ page, output });
  await cashDocumentsFlow({ page, db, output, user });
  await changePasswordFlow({ page, output, username: prefix, password });
  assert.deepEqual(errors, []);
  console.log(
    "UI remito digital minorista OK: número propio, búsqueda, impresión/PDF y devolución por número MIN; validaciones explicadas sin enviar ventas inválidas y comprobante disponible al guardar; edición de filas, teclado, precio protegido, validaciones y duplicados; apertura, minorista con descuento y cobro dividido, reintentos sin duplicados, PDF, devolución, cierre inmutable, mayorista con cobro FIFO y móvil.",
  );
} catch (error) {
  if (page)
    await page
      .screenshot({ path: output + "/ventas-ui-error.png", fullPage: true })
      .catch(() => {});
  throw error;
} finally {
  await browser?.close();
  await vite?.close();
  await app?.close();
  if (user) {
    await db.execute("DELETE FROM Movimiento_Caja WHERE Id_Usuario=?", [user]);
    await db.execute("DELETE FROM Caja_Turno WHERE Id_Usuario=?", [user]);
  }

  if (user) {
    const [notes] = await db.execute(
      "SELECT Id FROM Nota_Credito WHERE Id_Usuario=?",
      [user],
    );
    for (const n of notes) {
      await db.execute(
        "DELETE FROM Reintegro_Cliente WHERE Id_Nota_Credito=?",
        [n.Id],
      );
      await db.execute(
        "DELETE FROM Detalle_Nota_Credito WHERE Id_Nota_Credito=?",
        [n.Id],
      );
      await db.execute("DELETE FROM Nota_Credito WHERE Id=?", [n.Id]);
    }
    const [sales] = await db.execute(
      "SELECT Id FROM Venta_Minorista WHERE Id_Usuario=?",
      [user],
    );
    for (const s of sales) {
      await db.execute(
        "DELETE FROM Cobro_Minorista WHERE Id_Venta_Minorista=?",
        [s.Id],
      );
      await db.execute(
        "DELETE FROM Detalle_Venta_Minorista WHERE Id_Venta_Minorista=?",
        [s.Id],
      );
      await db.execute("DELETE FROM Venta_Minorista WHERE Id=?", [s.Id]);
    }
  }
  if (user)
    await db.execute("DELETE FROM auditoria_eventos WHERE actor_id=?", [user]);
  if (client) {
    const [rows] = await db.execute(
      "SELECT Id FROM Remito WHERE Id_Cliente=?",
      [client],
    );
    for (const r of rows) {
      await db.execute("DELETE FROM Detalle_Remito WHERE Id_Remito=?", [r.Id]);
      await db.execute("DELETE FROM remito_operacion WHERE remito_id=?", [
        r.Id,
      ]);
      await db.execute("DELETE FROM Remito WHERE Id=?", [r.Id]);
    }
    await db.execute("DELETE FROM Pago_Cte WHERE ID_Cliente=?", [client]);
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
  if (user) {
    await db.execute("DELETE FROM sesiones WHERE usuario_id=?", [user]);
    await db.execute("DELETE FROM usuario_seguridad WHERE usuario_id=?", [
      user,
    ]);
    await db.execute("DELETE FROM Usuario WHERE Id=?", [user]);
  }
  if (employee) await db.execute("DELETE FROM Empleado WHERE Id=?", [employee]);
  await db.end();
}
