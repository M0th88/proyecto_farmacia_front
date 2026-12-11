// Reglas de la dispensación asistencial: no se conecta a ninguna base de datos.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import ts from "typescript";

const require = createRequire(import.meta.url);
function load(path, deps = {}) {
  const { outputText } = ts.transpileModule(
    readFileSync(new URL(path, import.meta.url), "utf8"),
    {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
      },
    },
  );
  const result = { exports: {} };
  new Function("require", "module", "exports", outputText)(
    (name) =>
      deps[name] ??
      (name === "@/lib/validation/user-fields"
        ? load("../src/lib/validation/user-fields.ts")
        : require(name)),
    result,
    result.exports,
  );
  return result.exports;
}

const validacion = load("../src/lib/validation/dispensacion.ts", {
  "@/lib/types/cadena-de-frio": load("../src/lib/types/cadena-de-frio.ts"),
});
const {
  dispensacionSchema,
  previsionSchema,
  problemaRecetaAsistencial,
  problemaVigenciaAsistencial,
  recetaAsistencialSchema,
  remesaSchema,
  solicitudDispensacionSchema,
  textoPrevision,
  VIGENCIA_RECETA_DIAS,
} = validacion;

const hoy = "2026-11-27";
const fechas = load("../src/lib/private/stock-dates.ts");
assert.equal(VIGENCIA_RECETA_DIAS, 180);
assert.equal(problemaRecetaAsistencial(hoy, hoy), null);
assert.equal(
  problemaRecetaAsistencial("2026-06-01", hoy),
  null,
  "dentro de 180 días",
);
assert.match(problemaRecetaAsistencial("2026-05-01", hoy), /más de 180 días/);
assert.match(problemaRecetaAsistencial("2026-11-28", hoy), /posterior a hoy/);
assert.equal(problemaVigenciaAsistencial("2026-05-01", hoy, hoy), null);
assert.match(
  problemaVigenciaAsistencial("2026-05-01", "2026-11-26", hoy),
  /vencida/,
);

const base = {
  claveOperacion: "6f1d2a3b-4c5d-4e6f-8a9b-0c1d2e3f4a5b",
  pacienteRut: "11.111.111-1",
  programaId: 1,
  receta: {
    medicoRut: "12.345.678-5",
    medicoNombre: "Dra. Prueba",
    fecha: hoy,
  },
  items: [{ medicamentoId: 1, cantidad: 30 }],
};
const parse = (c = {}) => dispensacionSchema.safeParse({ ...base, ...c });
const recetaNueva = {
  pacienteRut: base.pacienteRut,
  programaId: 1,
  folio: "RX-TEST",
  medicoRut: base.receta.medicoRut,
  medicoNombre: base.receta.medicoNombre,
  tipo: "AGUDA",
  emitidaEn: hoy,
  vigenteHasta: hoy,
  lineas: [
    { medicamentoId: 1, prescrita: 30, indicacion: "Indicación ficticia" },
  ],
};
assert.equal(recetaAsistencialSchema.safeParse(recetaNueva).success, true);
assert.equal(
  recetaAsistencialSchema.safeParse({
    ...recetaNueva,
    vigenteHasta: "2026-11-26",
  }).success,
  false,
);
const sinEntrega = {
  claveOperacion: base.claveOperacion,
  pacienteRut: base.pacienteRut,
  recetaId: 1,
  items: [
    {
      medicamentoId: 1,
      solicitada: 30,
      cantidad: 0,
      motivo: "FALTA_STOCK",
      proximoPaso: "Esperar reposición",
    },
  ],
};
assert.equal(solicitudDispensacionSchema.safeParse(sinEntrega).success, true);
assert.equal(
  solicitudDispensacionSchema.safeParse({
    ...sinEntrega,
    items: [{ ...sinEntrega.items[0], proximoPaso: "" }],
  }).success,
  false,
);
assert.ok(parse().success);
assert.match(
  parse({ pacienteRut: "11.111.111-2" }).error.issues[0].message,
  /RUT del paciente/,
);
assert.equal(parse({ items: [] }).success, false);
assert.equal(
  parse({ items: [{ medicamentoId: 1, cantidad: 1.5 }] }).success,
  false,
);
assert.equal(
  parse({ items: [{ medicamentoId: 1, cantidad: 0 }] }).success,
  false,
);
assert.ok(
  parse({
    retira: {
      rut: "12.345.678-5",
      nombre: "Hijo Prueba",
      parentesco: "Hijo/a",
    },
  }).success,
);
assert.match(
  parse({
    retira: {
      rut: "12.345.678-5",
      nombre: "Hijo Prueba",
      parentesco: "Vecino",
    },
  }).error.issues[0].message,
  /parentesco/,
);

const remesa = (c = {}) =>
  remesaSchema.safeParse({
    guia: "GD-1",
    items: [
      {
        medicamentoId: 1,
        numeroLote: "L1",
        fechaVencimiento: "2028-01-31",
        cantidad: 10,
        ubicacionId: 1,
      },
    ],
    ...c,
  });
assert.ok(remesa().success);
assert.equal(remesa().data.proveedor, "CENABAST");
assert.match(remesa({ guia: "" }).error.issues[0].message, /guía/);
assert.equal(remesa({ items: [] }).success, false);

// Previsión: el tramo se exige solo para Fonasa y se descarta en las demás.
assert.deepEqual(
  previsionSchema.parse({ prevision: "FONASA", tramoFonasa: "B" }),
  {
    prevision: "FONASA",
    tramoFonasa: "B",
  },
);
assert.match(
  previsionSchema.safeParse({ prevision: "FONASA" }).error.issues[0].message,
  /tramo Fonasa/,
);
assert.deepEqual(
  previsionSchema.parse({ prevision: "ISAPRE", tramoFonasa: "A" }),
  {
    prevision: "ISAPRE",
    tramoFonasa: "",
  },
);
assert.equal(previsionSchema.safeParse({ prevision: "OTRA" }).success, false);
assert.equal(textoPrevision("FONASA", "C"), "Fonasa tramo C");
assert.equal(textoPrevision("ISAPRE", null), "Isapre");
assert.equal(textoPrevision(null, null), "Previsión sin registrar");

// Medianoche en Chile, tanto durante el horario de verano como en invierno.
const recetas = load("../src/lib/validation/recetas.ts");
for (const [vence, antes, despues] of [
  ["2026-12-02", "2026-12-03T02:59:59.999Z", "2026-12-03T03:00:00Z"],
  ["2026-06-02", "2026-06-03T03:59:59.999Z", "2026-06-03T04:00:00Z"],
  ["2026-04-04", "2026-04-05T03:59:59.999Z", "2026-04-05T04:00:00Z"],
  ["2026-09-05", "2026-09-06T03:59:59.999Z", "2026-09-06T04:00:00Z"],
]) {
  const fechaLote = fechas.diaDb(vence);
  const hoyAntes = fechas.stockDate(new Date(antes));
  const hoyDespues = fechas.stockDate(new Date(despues));
  assert.equal(fechas.fechaVencimientoAsistencial(fechaLote), vence);
  assert.equal(fechas.fechaFilaStock(vence), vence);
  assert.equal(fechas.vencioEnAsistencial(fechaLote, hoyAntes), false);
  assert.equal(fechas.vencioEnAsistencial(fechaLote, hoyDespues), true);
  assert.equal(fechas.diasParaVencerEnAsistencial(fechaLote, hoyAntes), 0);
  assert.equal(fechas.diasParaVencerEnAsistencial(fechaLote, hoyDespues), -1);
  let ahora = new Date(antes);
  let stockCargado = 0;
  const db = {
    paciente: {
      findUnique: async () => ({
        id: 1,
        inscripciones: [
          {
            activo: true,
            desde: new Date("2026-01-01T00:00:00Z"),
            programa: {
              activo: true,
              medicamentos: [
                { medicamentoId: 1, medicamento: { nombre: "Prueba" } },
              ],
            },
          },
        ],
        dispensaciones: [],
      }),
    },
    dispensacion: { findMany: async () => [] },
    dispensacionDetalle: { groupBy: async () => [] },
    stock: {
      findMany: async ({ where }) => {
        stockCargado += 1;
        assert.deepEqual(where.lote.medicamento, { activo: true });
        return [fechaLote, fechaLote]
          .filter((fecha) => fecha >= where.lote.fechaVencimiento.gte)
          .map((fechaVencimiento, id) => ({
            id,
            loteId: id + 1,
            cantidad: 3,
            cantidadBloqueada: 2,
            lote: { medicamentoId: 1, numeroLote: `L-${id}`, fechaVencimiento },
          }));
      },
    },
  };
  const { fichaPaciente } = load("../src/lib/asistencial/dispensacion.ts", {
    "server-only": {},
    "./controlados": {},
    "./movimientos": {},
    "@/lib/auditoria/eventos": {},
    "@/generated/asistencial/client": { Prisma: {} },
    "@/lib/db/prisma-asistencial": { prismaAsistencial: db },
    "@/lib/inventario/cadena-de-frio": {},
    "@/lib/private/stock-dates": fechas,
    "@/lib/validation/dispensacion": validacion,
    "@/lib/validation/recetas": {
      hoyChile: (fecha = ahora) => recetas.hoyChile(fecha),
    },
  });
  assert.equal(
    (await fichaPaciente(base.pacienteRut)).programas[0].medicamentos[0].stock,
    2,
  );
  ahora = new Date(despues);
  assert.equal(
    (await fichaPaciente(base.pacienteRut)).programas[0].medicamentos[0].stock,
    0,
  );
  assert.equal(stockCargado, 2);
}

console.log("Reglas de dispensación asistencial: OK");
