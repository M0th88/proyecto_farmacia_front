// Prueba PostgreSQL con datos ficticios. Cada farmacia revierte su transacción.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";

assert.ok(
  process.argv.includes("--base-de-simulacion"),
  "Usa --base-de-simulacion solo con bases de prueba.",
);
const raiz = new URL("../", import.meta.url);
registerHooks({
  resolve(specifier, contexto, siguiente) {
    if (specifier === "server-only")
      return {
        url: "data:text/javascript,export%20%7B%7D",
        shortCircuit: true,
      };
    const url = specifier.startsWith("@/")
      ? new URL(`src/${specifier.slice(2)}.ts`, raiz)
      : specifier.startsWith(".") && contexto.parentURL?.startsWith("file:")
        ? new URL(`${specifier}.ts`, contexto.parentURL)
        : null;
    if (url && existsSync(fileURLToPath(url)))
      return siguiente(url.href, contexto);
    return siguiente(specifier, contexto);
  },
});
const { prismaPrivada } = await import("../src/lib/db/prisma-privada.ts");
const { prismaAsistencial } = await import(
  "../src/lib/db/prisma-asistencial.ts"
);
const { ejecutarCadenaFrio, registrarRecepcionFrio } = await import(
  "../src/lib/inventario/cadena-de-frio.ts"
);
const { cadenaFrioSchema } = await import("../src/lib/types/cadena-de-frio.ts");
const { aptStock } = await import("../src/lib/fefo.ts");
const revertir = new Error("Revertir fixtures de cadena de frío");

assert.equal(
  cadenaFrioSchema.safeParse({
    accion: "EQUIPO",
    nombre: "Prueba",
    ubicacionId: 1,
    minima: 8,
    maxima: 2,
  }).success,
  false,
);

try {
  for (const [farmacia, db] of [
    ["privada", prismaPrivada],
    ["asistencial", prismaAsistencial],
  ]) {
    const prefijo = `FRIO-TEST-${randomUUID()}`;
    try {
      await db.$transaction(
        async (tx) => {
          // Los comandos se ejecutan en la misma transacción que los fixtures.
          const dbPrueba = { $transaction: (operacion) => operacion(tx) };
          const sucursal =
            farmacia === "privada"
              ? (await tx.sucursal.create({ data: { nombre: prefijo } })).id
              : undefined;
          const comando = (body) =>
            ejecutarCadenaFrio(
              dbPrueba,
              farmacia,
              sucursal,
              1,
              cadenaFrioSchema.parse(body),
            );
          const a = await tx.ubicacionInventario.create({
            data: {
              nombre: `${prefijo}-A`,
              tipo: "BODEGA",
              sucursalId: sucursal,
            },
          });
          const b = await tx.ubicacionInventario.create({
            data: {
              nombre: `${prefijo}-B`,
              tipo: "BODEGA",
              sucursalId: sucursal,
            },
          });
          const eqA = await comando({
            accion: "EQUIPO",
            nombre: a.nombre,
            ubicacionId: a.id,
            minima: 2,
            maxima: 8,
          });
          const eqB = await comando({
            accion: "EQUIPO",
            nombre: b.nombre,
            ubicacionId: b.id,
            minima: 2,
            maxima: 8,
          });
          const medicamento = await tx.medicamento.create({
            data: { nombre: prefijo, condicionVenta: "VENTA_DIRECTA" },
          });
          await comando({
            accion: "PRODUCTO",
            medicamentoId: medicamento.id,
            minima: 2,
            maxima: 8,
            referencia: "Ficha simulada",
          });
          const producto = await tx.medicamento.findUniqueOrThrow({
            where: { id: medicamento.id },
          });
          const vence = new Date(Date.now() + 30 * 86_400_000);
          const ahora = Date.now();
          const lote = await tx.lote.create({
            data: {
              medicamentoId: producto.id,
              numeroLote: prefijo,
              fechaVencimiento: vence,
              ...(farmacia === "privada" && {
                estado: "APTO",
                precisionVencimiento: "DIA",
                rotuloVencimiento: vence.toISOString().slice(0, 10),
              }),
            },
          });
          const lectura = (minima, maxima, segundos) => ({
            minima,
            maxima,
            observadaEn: new Date(ahora - segundos * 1000).toISOString(),
            referencia: "Termómetro ficticio",
          });
          const agregar = (ubicacionId, cantidad) =>
            tx.stock.upsert({
              where: { loteId_ubicacionId: { loteId: lote.id, ubicacionId } },
              update: { cantidad: { increment: cantidad } },
              create: {
                ubicacionId,
                loteId: lote.id,
                cantidad,
                ...(farmacia === "privada" && {
                  fechaRecepcion: new Date(ahora - 60_000),
                }),
              },
            });
          const stockA = await agregar(a.id, 10);
          const stockB = await agregar(b.id, 10);
          assert.equal(
            await registrarRecepcionFrio(
              tx,
              stockA,
              producto,
              10,
              1,
              lectura(4, 6, 60),
            ),
            false,
          );
          assert.equal(
            await registrarRecepcionFrio(
              tx,
              stockB,
              producto,
              10,
              1,
              lectura(4, 6, 60),
            ),
            false,
          );
          const saldo = (id) =>
            tx.stock.findUniqueOrThrow({
              where: { id },
              include: { lote: true },
            });
          // Dos unidades ya retenidas por una causa ajena a temperatura.
          await tx.stock.update({
            where: { id: stockA.id },
            data: { cantidadBloqueada: 2 },
          });
          await tx.casoCuarentena.create({
            data: {
              stockId: stockA.id,
              tipo: "SANITARIA",
              cantidad: 2,
              motivo: "Prueba de cuarentena previa",
              registradoPor: 1,
            },
          });
          const registrar = (equipoId, lec) => ({
            accion: "LECTURA",
            equipoId,
            lectura: lec,
            clave: randomUUID(),
          });
          const desviacion = registrar(eqA.id, lectura(3, 10, 50));
          const incidente = await comando(desviacion);
          assert.ok(incidente.incidenteId);
          assert.deepEqual(await comando(desviacion), incidente);
          const otraDesviacion = await comando(
            registrar(eqA.id, lectura(3, 9, 40)),
          );
          assert.equal(otraDesviacion.incidenteId, incidente.incidenteId);
          assert.equal((await saldo(stockA.id)).cantidadBloqueada, 10);
          assert.equal((await saldo(stockB.id)).cantidadBloqueada, 0);
          if (farmacia === "privada") {
            assert.equal(aptStock(await saldo(stockA.id)), false);
            assert.equal(aptStock(await saldo(stockB.id)), true);
          }
          const decision = (incidenteId, accion) => ({
            accion: "DECISION",
            decision: accion,
            incidenteId,
            motivo: "Evaluación de prueba",
            respaldo: "Acta simulada",
            clave: randomUUID(),
          });
          await assert.rejects(
            comando(decision(incidente.incidenteId, "LIBERAR")),
            /dentro de rango/,
          );
          await comando(registrar(eqA.id, lectura(4, 6, 20)));
          assert.equal((await saldo(stockA.id)).cantidadBloqueada, 10);
          const liberar = decision(incidente.incidenteId, "LIBERAR");
          assert.deepEqual(await comando(liberar), await comando(liberar));
          assert.equal((await saldo(stockA.id)).cantidadBloqueada, 2);
          const nuevaRecepcion = await agregar(b.id, 2);
          assert.equal(
            await registrarRecepcionFrio(tx, nuevaRecepcion, producto, 2, 1),
            true,
          );
          assert.equal((await saldo(stockB.id)).cantidadBloqueada, 2);
          const ingreso = await tx.incidenteFrio.findFirstOrThrow({
            where: { equipoId: eqB.id, origen: "RECEPCION" },
          });
          await comando(decision(ingreso.id, "BAJA"));
          assert.equal((await saldo(stockB.id)).cantidad, 10);
          assert.equal((await saldo(stockB.id)).cantidadBloqueada, 0);
          throw revertir;
        },
        { isolationLevel: "Serializable", timeout: 90_000 },
      );
    } catch (error) {
      if (error !== revertir) throw error;
    }
    assert.equal(await db.medicamento.count({ where: { nombre: prefijo } }), 0);
    console.log(
      `${farmacia}: excursión localizada, reintentos, recuperación, liberación, recepción sin lectura y baja verificados.`,
    );
  }
} finally {
  await Promise.all([
    prismaPrivada.$disconnect(),
    prismaAsistencial.$disconnect(),
  ]);
}
