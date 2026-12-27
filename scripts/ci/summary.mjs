// #==========# RESUMEN VISIBLE EN LA EJECUCIÓN DE GITHUB #==========#
import { appendFile } from "node:fs/promises";
const rows = [
  ["Dependencias y auditoría", "CI_AUDIT_RESULT"],
  ["Tipos", "CI_TYPES_RESULT"],
  ["Compilación", "CI_BUILD_RESULT"],
  ["Pruebas generales", "CI_BACKEND_RESULT"],
  ["Stock opcional en base aislada", "CI_STOCK_RESULT"],
  ["Backups y restauración en base aislada", "CI_BACKUPS_RESULT"],
  ["Navegador Chromium", "CI_BROWSER_RESULT"],
];
const labels = {
  success: "✅ Aprobado",
  failure: "❌ Falló",
  skipped: "⏭️ No ejecutado",
  cancelled: "Cancelado",
};
const report = [
  "## Verificaciones Del Sol",
  "",
  "| Comprobación | Resultado |",
  "| --- | --- |",
  ...rows.map(
    ([title, key]) =>
      `| ${title} | ${labels[process.env[key]] ?? "No ejecutado"} |`,
  ),
  "",
  "Los XML JUnit y las capturas están en el artefacto **resultados-pruebas** (retención: 7 días).",
  "Las bases de datos y credenciales usadas pertenecen únicamente al contenedor temporal de este trabajo.",
  "",
];
await appendFile(process.env.GITHUB_STEP_SUMMARY, report.join("\n"));
