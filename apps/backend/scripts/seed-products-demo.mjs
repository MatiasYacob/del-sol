import { applicationDatabase } from "./application-database.mjs";
import { mysqlSecurity } from "./mysql-security.mjs";
// #==========# CATÁLOGO FICTICIO Y STOCK DE PRUEBA EN TRES LOCALES #==========#
// Desde apps/backend: node scripts/seed-products-demo.mjs
// La carga es transaccional y no sobrescribe una demo que ya se esté usando.
import { loadEnvFile } from "node:process";
import { randomUUID } from "node:crypto";
import mysql from "mysql2/promise";

loadEnvFile(new URL("../.env", import.meta.url));
if (
  process.env.NODE_ENV === "production" ||
  !process.env.DB_NAME?.endsWith("_dev")
) {
  throw new Error(
    "Esta carga demo solo se permite en una base de desarrollo terminada en _dev.",
  );
}
if (process.argv.length > 2)
  throw new Error("La carga demo no admite argumentos.");
const enabledLocals = (process.env.STOCK_LOCALS ?? "1,2,3")
  .split(",")
  .map((value) => Number(value.trim()));
if (![1, 2, 3].every((local) => enabledLocals.includes(local))) {
  throw new Error(
    "La demo requiere que los locales 1, 2 y 3 estén habilitados.",
  );
}

const MARKER = "del-sol-products-demo-v1";
const ACTOR_ID = 2000000010;
const ACTOR_NAME = "DEMO_carga_catalogo";
const brands = [
  "DEMO LubriSur",
  "DEMO Brillo Auto",
  "DEMO FiltroMax",
  "DEMO ElectroRuta",
  "DEMO Ruta Accesorios",
  "DEMO TallerPro",
];
// Todos los nombres, precios y cantidades son ilustrativos, no datos comerciales reales.
const products = [
  ["DEMO-LUB-001", "Aceite 10W40 1 litro", 0, "6500.00", "5500.00", "4200.00"],
  [
    "DEMO-LUB-002",
    "Aceite sintético 5W30 4 litros",
    0,
    "32500.50",
    "28900.00",
    "21750.25",
  ],
  [
    "DEMO-LUB-003",
    "Aceite para transmisión 1 litro",
    0,
    "8900.90",
    "7600.00",
    "5900.00",
  ],
  [
    "DEMO-COS-001",
    "Shampoo automotor 1 litro",
    1,
    "4200.00",
    "3500.00",
    "2600.00",
  ],
  ["DEMO-COS-002", "Cera líquida 500 ml", 1, "7800.50", "6500.00", "4800.00"],
  [
    "DEMO-COS-003",
    "Silicona para interiores 250 ml",
    1,
    "3100.75",
    "2600.00",
    "1900.50",
  ],
  [
    "DEMO-FIL-001",
    "Filtro de aceite universal",
    2,
    "5900.00",
    "4900.00",
    "3650.00",
  ],
  [
    "DEMO-FIL-002",
    "Filtro de aire estándar",
    2,
    "7400.00",
    "6200.00",
    "4700.00",
  ],
  [
    "DEMO-FIL-003",
    "Filtro de combustible estándar",
    2,
    "6100.25",
    "5100.00",
    "3800.00",
  ],
  ["DEMO-ELE-001", "Lámpara H4 12V", 3, "3500.00", "2900.00", "2100.00"],
  ["DEMO-ELE-002", "Lámpara H7 12V", 3, "4300.50", "3600.00", "2700.00"],
  [
    "DEMO-ELE-003",
    "Kit de fusibles automotor",
    3,
    "2200.00",
    "1800.00",
    "1250.00",
  ],
  ["DEMO-ACC-001", "Paño de microfibra", 4, "1800.00", "1450.00", "950.00"],
  [
    "DEMO-ACC-002",
    "Escobilla limpiaparabrisas 20 pulgadas",
    4,
    "9500.00",
    "7900.00",
    "5900.00",
  ],
  [
    "DEMO-ACC-003",
    "Cepillo para limpieza de llantas",
    4,
    "4600.90",
    "3800.00",
    "2800.00",
  ],
  [
    "DEMO-TAL-001",
    "Refrigerante concentrado 1 litro",
    5,
    "5400.00",
    "4500.00",
    "3300.00",
  ],
  [
    "DEMO-TAL-002",
    "Líquido de frenos DOT 4 - ejemplo dado de baja",
    5,
    "6800.00",
    "5700.00",
    "4200.00",
  ],
  [
    "DEMO-TAL-003",
    "Lubricante multiuso - ejemplo dado de baja",
    5,
    "3900.00",
    "3200.00",
    "2350.00",
  ],
];

const db = await mysql.createConnection({
  ...mysqlSecurity(),
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: applicationDatabase(),
});
let locked = false;
try {
  const [lock] = await db.execute("SELECT GET_LOCK(?,5) AS acquired", [
    process.env.DB_NAME + ":products-demo-v1",
  ]);
  if (Number(lock[0].acquired) !== 1)
    throw new Error("Otra carga demo está en curso.");
  locked = true;
  await db.beginTransaction();
  const codes = products.map((product) => product[0]);
  const [existing] = await db.query(
    "SELECT p.Id,p.`Código` AS code FROM Produto p WHERE p.`Código` IN (?)",
    [codes],
  );
  const [existingBrands] = await db.query(
    "SELECT Id FROM Marca WHERE `Descripción` IN (?)",
    [brands],
  );
  if (existing.length || existingBrands.length) {
    const [owned] = await db.execute(
      "SELECT COUNT(*) AS total FROM auditoria_eventos WHERE actor_id=? AND actor_nombre=? AND modulo='productos' AND accion='crear' AND JSON_UNQUOTE(JSON_EXTRACT(detalle,'$.demo'))=?",
      [ACTOR_ID, ACTOR_NAME, MARKER],
    );
    if (
      existing.length !== products.length ||
      existingBrands.length !== brands.length ||
      Number(owned[0].total) !== products.length
    ) {
      throw new Error(
        "Hay datos con nombres/códigos reservados o una carga parcial; no se sobrescribió nada.",
      );
    }
    await db.commit();
    console.log(
      "La demo ya está cargada: se conservaron sus precios, estados y cantidades actuales sin duplicar ni reiniciar datos.",
    );
  } else {
    const [actor] = await db.execute("SELECT Id FROM Usuario WHERE Id=?", [
      ACTOR_ID,
    ]);
    if (actor.length)
      throw new Error(
        "El identificador reservado para la demo pertenece a una cuenta real.",
      );
    const now = Date.now();
    let sequence = 0;
    async function event(module, action, id, before, after) {
      // Actor ficticio explícito: no atribuir la carga a un usuario real.
      await db.execute(
        `INSERT INTO auditoria_eventos
        (fecha_ms,actor_id,actor_nombre,modulo,accion,registro_id,detalle) VALUES (?,?,?,?,?,?,?)`,
        [
          now - 7200000 + sequence++ * 1000,
          ACTOR_ID,
          ACTOR_NAME,
          module,
          action,
          id,
          JSON.stringify({ demo: MARKER, before, after }),
        ],
      );
    }
    const brandIds = [];
    for (const description of brands) {
      const [row] = await db.execute(
        "INSERT INTO Marca (`Descripción`) VALUES (?)",
        [description],
      );
      brandIds.push(row.insertId);
      await event("marcas", "crear", row.insertId, null, { description });
    }
    for (const [index, definition] of products.entries()) {
      const [
        code,
        description,
        brandIndex,
        retailPrice,
        wholesalePrice,
        purchasePrice,
      ] = definition;
      const name = "DEMO " + description;
      const [inserted] = await db.execute(
        "INSERT INTO Produto (`Código`,Nombre,Id_Marca,Precio_Minorista,Precio_Mayorista,Precio_Compra) VALUES (?,?,?,?,?,?)",
        [
          code,
          name,
          brandIds[brandIndex],
          retailPrice,
          wholesalePrice,
          purchasePrice,
        ],
      );
      const id = inserted.insertId;
      await db.execute(
        "INSERT INTO producto_estado(producto_id,activo) VALUES (?,1)",
        [id],
      );
      const product = {
        code,
        name,
        brandId: brandIds[brandIndex],
        retailPrice,
        wholesalePrice,
        purchasePrice,
        active: true,
      };
      await event("productos", "crear", id, null, product);
      const quantities =
        index >= 15
          ? [0, 0, 0]
          : [
              24 + (index % 4) * 8,
              index % 3 === 0 ? 0 : 5 + (index % 4) * 3,
              index % 4 === 0 ? 2 : 16 + (index % 3) * 7,
            ];
      for (const local of [1, 2, 3]) {
        const minimum = [10, 8, 6][local - 1],
          quantity = quantities[local - 1];
        const [stock] = await db.execute(
          "INSERT INTO Stock_Producto(Id_Producto,Stock,Stock_Minimo,Local) VALUES (?,0,0,?)",
          [id, local],
        );
        const before = {
          productId: id,
          code,
          name,
          local,
          stock: 0,
          minimum: 0,
          quantity: null,
          reason: null,
          requestId: null,
        };
        const configured = { ...before, minimum };
        await db.execute(
          "UPDATE Stock_Producto SET Stock_Minimo=? WHERE Id=?",
          [minimum, stock.insertId],
        );
        await event("stock", "editar", stock.insertId, before, configured);
        if (quantity > 0) {
          const after = {
            ...configured,
            stock: quantity,
            quantity,
            reason: "Carga inicial DEMO - datos ficticios de prueba",
            requestId: randomUUID(),
          };
          await db.execute("UPDATE Stock_Producto SET Stock=? WHERE Id=?", [
            quantity,
            stock.insertId,
          ]);
          await event("stock", "ingreso", stock.insertId, configured, after);
        }
      }
      // Dos bajas de ejemplo con saldo cero, coherentes con las reglas del módulo.
      if (index >= 16) {
        await db.execute(
          "UPDATE producto_estado SET activo=0 WHERE producto_id=?",
          [id],
        );
        await event("productos", "desactivar", id, product, {
          ...product,
          active: false,
        });
      }
    }
    await db.commit();
    console.log(
      `Cargados ${brands.length} marcas, ${products.length} productos y ${products.length * 3} filas de stock DEMO. 16 productos activos y 2 dados de baja; auditoría con actor ficticio ${ACTOR_NAME}.`,
    );
  }
} catch (error) {
  await db.rollback();
  console.error("No se pudo cargar la demo:", error.code ?? error.message);
  process.exitCode = 1;
} finally {
  if (locked)
    await db.execute("SELECT RELEASE_LOCK(?)", [
      process.env.DB_NAME + ":products-demo-v1",
    ]);
  await db.end();
}
