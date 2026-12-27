// #==========# ENTORNO DE PRUEBAS LOCAL O PROVISTO POR CI #==========#
import { loadEnvFile } from "node:process";
try {
  // Las variables ya definidas por el runner tienen prioridad sobre este archivo.
  loadEnvFile(new URL("../.env", import.meta.url));
} catch (error) {
  if (error.code !== "ENOENT") throw error;
}
for (const name of [
  "DB_HOST",
  "DB_NAME",
  "DB_USER",
  "DB_PASSWORD",
  "FRONTEND_ORIGIN",
]) {
  if (process.env[name] === undefined)
    throw Error(`Falta configurar ${name} para las pruebas.`);
}
if (
  process.env.GITHUB_ACTIONS === "true" &&
  !/^(del_sol_ci(?:_browser)?|del_sol_backup_ci|del_sol_stock_test_[a-f0-9]{12})$/.test(
    process.env.DB_NAME,
  )
) {
  throw Error("GitHub Actions solo puede usar las bases de prueba previstas.");
}
