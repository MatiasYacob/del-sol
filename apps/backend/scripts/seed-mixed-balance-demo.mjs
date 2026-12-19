// #==========# DEUDA VENCIDA + REMITO NUEVO, SIN DUPLICAR LA DEMO #==========#
// Desde la raíz: node apps/backend/scripts/seed-mixed-balance-demo.mjs
import { loadEnvFile } from "node:process";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "../dist/app.module.js";
import { DatabaseService } from "../dist/database/database.service.js";
import { SalesService } from "../dist/sales/sales.service.js";
import { ClientsRepository } from "../dist/clients/clients.repository.js";

loadEnvFile(new URL("../.env", import.meta.url));
if (
  process.env.NODE_ENV === "production" ||
  !process.env.DB_NAME?.endsWith("_dev")
)
  throw new Error(
    "La demo solo se permite en una base de desarrollo terminada en _dev.",
  );
if (process.argv.length > 2)
  throw new Error("La carga demo no admite argumentos.");
const app = await NestFactory.createApplicationContext(AppModule, {
  logger: false,
});
try {
  const pool = app.get(DatabaseService).pool;
  const [clients] = await pool.execute(
    "SELECT id FROM Cliente WHERE Nombre=? AND Estado=1",
    ["DEMO Almacén El Encuentro"],
  );
  if (clients.length !== 1)
    throw new Error("Primero cargá la demo de clientes y su saldo vencido.");
  const id = clients[0].id;
  const clientsRepository = app.get(ClientsRepository);
  const client = await clientsRepository.get(id);
  const note = "DEMO: venta nueva para probar deuda mixta.";
  const [existing] = await pool.execute(
    "SELECT Id FROM Remito WHERE Id_Cliente=? AND `Observación`=?",
    [id, note],
  );
  if (!existing.length) {
    if (!client.overdue)
      throw new Error(
        "El ejemplo requiere que el cliente DEMO ya tenga deuda vencida.",
      );
    const [actors] = await pool.query(
      "SELECT u.Id FROM Usuario u JOIN usuario_seguridad s ON s.usuario_id=u.Id JOIN Rol r ON r.Id=u.Id_Rol WHERE s.activo=1 AND r.`Descripción`='Administrador del sistema' ORDER BY u.Id LIMIT 1",
    );
    if (!actors.length) throw new Error("Se requiere un administrador activo.");
    const [products] = await pool.query(
      "SELECT p.Id FROM Produto p JOIN producto_estado e ON e.producto_id=p.Id JOIN Stock_Producto s ON s.Id_Producto=p.Id WHERE p.`Código`='DEMO-LUB-001' AND e.activo=1 AND s.Local=1 AND s.Stock>=1 AND p.Precio_Mayorista>0",
    );
    if (products.length !== 1)
      throw new Error(
        "Se requiere el producto DEMO-LUB-001 con stock en el local 1.",
      );
    const result = await app.get(SalesService).create(String(actors[0].Id), {
      clientId: id,
      local: 1,
      items: [{ productId: products[0].Id, quantity: 1 }],
      note,
      requestId: "b3d8e204-8a17-49c2-940b-569f8e06aa41",
    });
    console.log(
      JSON.stringify({ remito: result.number, nuevaDeuda: result.amount }),
    );
  } else console.log("El remito DEMO ya existe: no se duplicó.");
  const result = await clientsRepository.get(id);
  console.log(
    JSON.stringify({
      cliente: result.name,
      saldo: result.balance,
      vencido: result.overdueBalance,
      proximoVencimientoDias: result.daysUntilNextDue,
    }),
  );
} finally {
  await app.close();
}
