// #==========# COMPROBANTES: TOTALES EXACTOS Y LECTURAS SIN EFECTOS #==========#
import "reflect-metadata";
import test from "node:test";
import assert from "node:assert/strict";
import {
  cashDocumentSummary,
  CashDocumentsService,
} from "../dist/sales/cash-documents.service.js";

test("comprobante de caja: importes grandes y netos negativos sin coma flotante", () => {
  const summary = cashDocumentSummary({
    expectedCash: "-0.05",
    methods: [
      {
        method: "tarjeta",
        income: "99999999999999999999.99",
        expense: "0.00",
        net: "99999999999999999999.99",
      },
      { method: "efectivo", income: "0.10", expense: "0.15", net: "-0.05" },
    ],
  });
  assert.equal(summary.income, "100000000000000000000.09");
  assert.equal(summary.expense, "0.15");
  assert.equal(summary.net, "99999999999999999999.94");
  assert.equal(summary.expectedCash, "-0.05");
  assert.deepEqual(
    cashDocumentSummary({ expectedCash: "100.00", methods: [] }),
    {
      expectedCash: "100.00",
      methods: [],
      income: "0.00",
      expense: "0.00",
      net: "0.00",
    },
  );
});

test("comprobante cerrado: conserva resumen, incluye todas las filas y respeta permisos", async () => {
  let role = "Administrativo de ventas",
    actorActive = true,
    closed = true,
    stored = true;
  const statements = [];
  const summary = {
    methods: [
      { method: "efectivo", income: "20.00", expense: "0.00", net: "20.00" },
    ],
    expectedCash: "120.00",
    declared: "119.00",
    difference: "-1.00",
    note: "Recuento final",
    requestId: "no-exponer",
  };
  const connection = {
    query: async (sql) => {
      statements.push(sql);
    },
    execute: async (sql, params) => {
      statements.push(sql);
      if (sql.includes("FROM Usuario u JOIN usuario_seguridad"))
        return [[{ activo: actorActive ? 1 : 0, role }]];
      if (sql.includes("FROM Caja_Turno t"))
        return [
          [
            {
              Id: 7,
              Id_Usuario: 2,
              Local: 1,
              Fecha_Apertura: new Date("2026-12-01T10:00:00Z"),
              Fecha_Cierre: closed ? new Date("2026-12-01T18:00:00Z") : null,
              Fondo_Inicial: "100.00",
              Efectivo_Declarado: "119.00",
              Diferencia: "-1.00",
              Observacion: "Fondo",
              Resumen_Cierre: stored ? JSON.stringify(summary) : null,
              username: "operador",
            },
          ],
        ];
      assert.match(sql, /FROM Movimiento_Caja/);
      assert.equal(params[0], 7);
      assert.doesNotMatch(sql, /LIMIT|OFFSET/);
      return [
        Array.from({ length: 13 }, (_, i) => ({
          id: i + 1,
          date: new Date("2026-12-01T12:00:00Z"),
          type: "ingreso",
          method: "efectivo",
          amount: "1.00",
          reason: "Prueba",
          paymentId: 1,
          collectionId: null,
          refundId: null,
        })),
      ];
    },
    commit: async () => statements.push("commit"),
    rollback: async () => statements.push("rollback"),
    release: () => statements.push("release"),
  };
  const service = new CashDocumentsService({
    pool: { getConnection: async () => connection },
  });
  const doc = await service.document("2", "7");
  assert.equal(doc.kind, "cierre");
  assert.equal(doc.movements.length, 13);
  assert.equal(
    doc.summary.expectedCash,
    "120.00",
    "No recalcula desde los movimientos posteriores",
  );
  assert.equal(doc.closingNote, "Recuento final");
  assert.equal(doc.summary.requestId, undefined);
  assert.ok(statements.some((s) => s.includes("READ ONLY")));
  assert.equal(statements.at(-1), "release");
  assert.equal(
    statements.some((s) => /^(UPDATE|DELETE|INSERT)/.test(s)),
    false,
  );
  await assert.rejects(service.document("9", "7"), /No podés/);
  assert.ok(statements.includes("rollback"));
  role = "Administrativo general";
  assert.equal((await service.document("9", "7")).id, 7);
  role = "Administrador del sistema";
  assert.equal((await service.document("9", "7")).id, 7);
  actorActive = false;
  await assert.rejects(service.document("2", "7"), /cuenta/);
  actorActive = true;
  stored = false;
  await assert.rejects(service.document("2", "7"), /resumen conservado/);
  await assert.rejects(service.document("2", "7", { page: "2" }), /campos/);
  await assert.rejects(service.document("2", "7 OR 1=1"));
});
