// Verifica el libro y el Excel con datos simulados, sin conectarse a AWS.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import ExcelJS from "exceljs";
import ts from "typescript";

const require = createRequire(import.meta.url);
function load(path, deps = {}) {
  const { outputText } = ts.transpileModule(
    readFileSync(new URL(path, import.meta.url), "utf8"),
    {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        esModuleInterop: true,
      },
    },
  );
  const result = { exports: {} };
  new Function("require", "module", "exports", outputText)(
    (name) => deps[name] ?? require(name),
    result,
    result.exports,
  );
  return result.exports;
}

const tipos = load("../src/lib/types/controlados.ts");
const meds = new Map([
  [
    1,
    {
      id: 1,
      nombre: "Controlado de prueba",
      condicionVenta: "RECETA_RETENIDA",
      controlLegal: "PSICOTROPICO",
    },
  ],
  [
    2,
    {
      id: 2,
      nombre: "Retenida de prueba",
      condicionVenta: "RECETA_RETENIDA",
      controlLegal: "NO_CONTROLADO",
    },
  ],
]);
const registros = [];
const existencias = new Map([
  [
    10,
    {
      id: 10,
      loteId: 1,
      ubicacionId: 100,
      cantidad: 4,
      cantidadBloqueada: 0,
    },
  ],
]);
const saldos = { 100: 1, 200: 2 };
const tx = {
  eventoAuditoria: { create: async () => ({ id: 1 }) },
  medicamento: { findUnique: async ({ where }) => meds.get(where.id) },
  movimientoStock: { create: async () => ({ id: ++movimiento }) },
  lote: {
    findUniqueOrThrow: async ({ where }) => ({
      medicamento: meds.get(where.id),
    }),
  },
  ubicacionInventario: {
    findUnique: async ({ where }) => ({ sucursalId: saldos[where.id] }),
  },
  stock: {
    aggregate: async ({ where }) => ({
      _sum: {
        cantidad: [...existencias.values()]
          .filter(
            (s) =>
              s.loteId === where.lote.medicamentoId &&
              saldos[s.ubicacionId] === where.ubicacion.sucursalId,
          )
          .reduce((n, s) => n + s.cantidad, 0),
      },
    }),
    findFirst: async ({ where }) => {
      const s = existencias.get(where.id);
      return s &&
        s.loteId === where.lote.medicamentoId &&
        saldos[s.ubicacionId] === where.ubicacion.sucursalId
        ? { ...s }
        : null;
    },
    updateMany: async ({ where, data }) => {
      const s = existencias.get(where.id);
      if (s.cantidad !== where.cantidad) return { count: 0 };
      Object.assign(s, data);
      return { count: 1 };
    },
  },
  registroControlado: {
    findUnique: async ({ where }) =>
      registros.find((r) => r.claveOperacion === where.claveOperacion),
    findFirst: async ({ where }) =>
      registros.findLast(
        (r) =>
          r.medicamentoId === where.medicamentoId &&
          r.sucursalId === where.sucursalId,
      ),
    create: async ({ data }) => {
      const r = {
        id: registros.length + 1,
        creadoEn: new Date("2026-12-04T13:00:00Z"),
        ...data,
      };
      registros.push(r);
      return r;
    },
    updateManyAndReturn: async ({ where, data }) => {
      const filas = registros.filter(
        (r) =>
          r.sucursalId === where.sucursalId &&
          where.id.in.includes(r.id) &&
          !r.firmadoEn,
      );
      for (const r of filas) Object.assign(r, data);
      return filas.map(({ id }) => ({ id }));
    },
  },
};
let movimiento = 0;
const db = { ...tx, $transaction: async (fn) => fn(tx) };
const deps = {
  "server-only": {},
  "@/lib/auditoria/eventos": load("../src/lib/auditoria/eventos.ts", {
    "server-only": {},
    "@/lib/types/auditoria": load("../src/lib/types/auditoria.ts"),
  }),
  "@/generated/privada/client": {
    Prisma: { TransactionIsolationLevel: { Serializable: "Serializable" } },
  },
  "@/lib/db/prisma-privada": { prismaPrivada: db },
  "@/lib/types/controlados": tipos,
};
const libro = load("../src/lib/private/controlados.ts", deps);
const periodoConsulta = {
  desde: "2026-11-06",
  hasta: "2026-12-05",
  gte: new Date("2026-11-06T03:00:00Z"),
  lt: new Date("2026-12-06T03:00:00Z"),
};
const consultasLibro = [];
const libroConsulta = load("../src/lib/private/controlados.ts", {
  ...deps,
  "@/lib/db/prisma-privada": {
    prismaPrivada: {
      registroControlado: {
        findMany: async (consulta) => {
          const filtro = consulta.where.creadoEn;
          if (filtro)
            for (const campo of Object.keys(filtro))
              assert.ok(
                ["gte", "lt"].includes(campo),
                `Filtro inválido: ${campo}`,
              );
          consultasLibro.push(consulta);
          return [];
        },
      },
      usuario: { findMany: async () => [] },
    },
  },
});
await libroConsulta.registrosLibro({
  sucursalId: 1,
  periodo: periodoConsulta,
  medicamentoId: 2,
  soloPendientes: true,
});
assert.deepEqual(consultasLibro[0].where, {
  sucursalId: 1,
  creadoEn: { gte: periodoConsulta.gte, lt: periodoConsulta.lt },
  medicamentoId: 2,
  firmadoEn: null,
});
await libroConsulta.registrosLibro({ sucursalId: null });
assert.equal(consultasLibro[1].where.creadoEn, undefined);
const recepciones = new Map();
tx.operacionRecepcion = {
  findUnique: async ({ where }) => recepciones.get(where.clave),
  create: async ({ data }) => recepciones.set(data.clave, data),
};
const { ejecutarRecepcion } = load("../src/lib/private/fefo-inventory.ts", {
  ...deps,
  "@/lib/fefo": {},
  "@/lib/private/branch-access": {},
  "@/lib/private/configuracion-almacen": {},
  "@/lib/private/controlados": libro,
  "@/lib/inventario/cadena-de-frio": {},
  "@/lib/private/stock-dates": {},
  "@/lib/types/fefo": {},
});
const { z } = require("zod");
const clave = randomUUID();
let recepcionesEjecutadas = 0;
const recibir = async () => ({ id: ++recepcionesEjecutadas });
const resultadoRecepcion = z.object({ id: z.number() });
assert.deepEqual(
  await ejecutarRecepcion(clave, { cantidad: 2 }, resultadoRecepcion, recibir),
  { id: 1 },
);
assert.deepEqual(
  await ejecutarRecepcion(clave, { cantidad: 2 }, resultadoRecepcion, recibir),
  { id: 1 },
);
await assert.rejects(
  ejecutarRecepcion(clave, { cantidad: 1 }, resultadoRecepcion, recibir),
  /otros datos/,
);

assert.throws(
  () =>
    libro.verificarClasificacion({ ...meds.get(1), controlLegal: "PENDIENTE" }),
  /clasificación/,
);
libro.verificarClasificacion(meds.get(2));
const apertura = (sucursalId, cantidad) => ({
  sucursalId,
  medicamentoId: 1,
  tipo: "APERTURA",
  cantidad,
  detalle: "Conteo de demostración",
  claveOperacion: randomUUID(),
});
await assert.rejects(
  libro.registrarMovimientoLibro(apertura(1, 5), 3),
  /conteo/,
);
await libro.registrarMovimientoLibro(apertura(1, 4), 3);
await libro.registrarMovimientoLibro(apertura(2, 0), 3);

const entrada = {
  tipo: "ENTRADA",
  loteId: 1,
  ubicacionId: 100,
  cantidad: 2,
  usuarioId: 3,
};
await assert.rejects(libro.registrarMovimientoStock(tx, entrada), /guía/);
const ingreso = await libro.registrarMovimientoStock(tx, entrada, {
  referencia: "GUIA-DEMO-1",
});
assert.equal(ingreso.saldo, 6);
const venta = { ...entrada, tipo: "SALIDA", cantidad: 1, ventaId: 20 };
assert.equal(
  await libro.registrarMovimientoStock(
    tx,
    { ...venta, loteId: 2 },
    { recetaId: 14 },
  ),
  undefined,
);
await assert.rejects(libro.registrarMovimientoStock(tx, venta), /receta/);
const salida = await libro.registrarMovimientoStock(tx, venta, {
  recetaId: 12,
});
assert.equal(salida.saldo, 5);
assert.equal(salida.recetaId, 12);
assert.equal(await libro.firmarRegistros([salida.id], 3, 2), 0);
assert.equal(await libro.firmarRegistros([salida.id], 3, 1), 1);

existencias.get(10).cantidad = salida.saldo;
const baja = {
  tipo: "PERDIDA",
  cantidad: 1,
  stockId: 10,
  sucursalId: 1,
  medicamentoId: 1,
  referencia: "ACTA-DEMO",
  detalle: "Baja de demostración",
  claveOperacion: randomUUID(),
};
const perdida = await libro.registrarMovimientoLibro(baja, 3);
assert.equal((await libro.registrarMovimientoLibro(baja, 3)).id, perdida.id);
assert.equal(existencias.get(10).cantidad, 4);
assert.equal(perdida.saldo, 4);
await assert.rejects(
  libro.registrarMovimientoLibro({ ...baja, cantidad: 2 }, 3),
  /otros datos/,
);
assert.equal(registros.findLast((r) => r.sucursalId === 2).saldo, 0);

db.sucursal = { findUnique: async () => ({ nombre: "Sucursal demo" }) };
tx.registroControlado.findMany = async ({ where }) =>
  where.creadoEn.gte
    ? registros
        .filter((r) => r.sucursalId === where.sucursalId)
        .map((r) => ({
          ...r,
          medicamento: meds.get(r.medicamentoId),
          receta: r.recetaId
            ? { tipo: "CHEQUE", folio: "CHEQUE-PRUEBA" }
            : null,
          movimientoStock: { lote: { numeroLote: "LOTE-PRUEBA" } },
        }))
    : [];
const simulacion = load("../src/lib/private/simulacion-controlados.ts", deps);
const archivo = load("../src/lib/private/reportes-export.ts", deps);
const reportes = await simulacion.reportesSimulacion(1, {
  desde: "2026-12-04",
  hasta: "2026-12-04",
  gte: new Date("2026-12-04"),
  lt: new Date("2026-12-05"),
});
assert.deepEqual(reportes[0].filas[0], {
  producto: "Controlado de prueba",
  inicial: 0,
  apertura: 4,
  entradas: 2,
  salidas: 2,
  ajustes: 0,
  final: 4,
});
assert.ok(reportes[1].filas.some((r) => r.folio === "CHEQUE-PRUEBA"));
assert.ok(reportes[1].filas.some((r) => r.referencia === "GUIA-DEMO-1"));
const workbook = new ExcelJS.Workbook();
await workbook.xlsx.load(await archivo.reportesXlsx(reportes));
assert.equal(workbook.worksheets.length, 2);
for (const hoja of workbook.worksheets)
  assert.match(String(hoja.getCell("A2").value), /Sin validez oficial/);
console.log(
  "Controlados: clasificación, apertura por sucursal, guía, receta, firma, baja idempotente y Excel simulado verificados.",
);
