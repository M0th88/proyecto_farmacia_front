import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import ts from "typescript";

const require = createRequire(import.meta.url);
const loaded = { exports: {} };
const code = ts.transpileModule(
  readFileSync(
    new URL("../src/lib/types/devoluciones-clientes.ts", import.meta.url),
    "utf8",
  ),
  {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  },
).outputText;
new Function("require", "module", "exports", code)(
  require,
  loaded,
  loaded.exports,
);
const { importesNetos, reembolsoParcial, devolucionClienteSchema } =
  loaded.exports;

// Ventas con descuento y devoluciones en distinto orden conservan cada centavo.
for (const total of [0, 0.01, 1, 2.99, 7.01, 8.99, 9]) {
  const importes = importesNetos(total, [
    { id: 2, subtotal: 6 },
    { id: 1, subtotal: 3 },
  ]);
  assert.equal(
    [...importes.values()].reduce((a, b) => a + b, 0),
    Math.round(total * 100),
  );
  for (const [id, vendidas] of [
    [1, 3],
    [2, 6],
  ]) {
    const porUnidad = Array.from({ length: vendidas }, (_, n) =>
      reembolsoParcial(importes.get(id), vendidas, n, 1),
    );
    assert.equal(
      Math.round(porUnidad.reduce((a, b) => a + b, 0) * 100),
      importes.get(id),
    );
    assert.equal(
      reembolsoParcial(importes.get(id), vendidas, 0, vendidas),
      importes.get(id) / 100,
    );
  }
}
assert.throws(() => reembolsoParcial(1000, 2, 1, 2), /cantidad/);
assert.throws(() => importesNetos(11, [{ id: 1, subtotal: 10 }]), /importe/);
const valido = {
  claveOperacion: randomUUID(),
  ventaId: 1,
  ubicacionId: 1,
  motivo: "Devolución de prueba",
  metodoPago: "EFECTIVO",
  referencia: "REF-PRUEBA",
  confirmado: true,
  lineas: [{ detalleVentaId: 1, cantidad: 1 }],
};
assert.ok(devolucionClienteSchema.safeParse(valido).success);
for (const cambio of [
  { confirmado: false },
  { lineas: [] },
  { lineas: [valido.lineas[0], valido.lineas[0]] },
  { metodoPago: "OTRO" },
  { lineas: [{ detalleVentaId: 1, cantidad: -1 }] },
  { lineas: [{ detalleVentaId: 1, cantidad: 0.5 }] },
])
  assert.equal(
    devolucionClienteSchema.safeParse({ ...valido, ...cambio }).success,
    false,
  );
console.log(
  "Devoluciones: descuentos, redondeo acumulativo, saldo completo y validación verificados.",
);
