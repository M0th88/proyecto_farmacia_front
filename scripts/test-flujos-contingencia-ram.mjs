import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";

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
    return url && existsSync(fileURLToPath(url))
      ? siguiente(url.href, contexto)
      : siguiente(specifier, contexto);
  },
});

export async function probarFlujos() {
  for (const farmacia of ["privada", "asistencial"]) {
    const url = new URL(process.env[`DATABASE_URL_${farmacia.toUpperCase()}`]);
    assert.equal(url.hostname, "127.0.0.1");
    assert.equal(url.pathname, `/farmacia_${farmacia}_historica`);
    assert.notEqual(url.port, "5433");
  }
  const { pharmacyDb } = await import("../src/lib/db/pharmacy-db.ts");
  const { leerPlanilla } = await import("../src/lib/contingencia/planilla.ts");
  const { conciliar } = await import("../src/lib/contingencia/conciliacion.ts");
  const { accesoRam, actualizarCaso, registrarCaso } = await import(
    "../src/lib/farmacovigilancia/casos.ts"
  );
  const { autorizarAdjunto, leerArchivo } = await import(
    "../src/lib/auditoria/adjuntos.ts"
  );
  const { datosRam } = await import("../src/lib/types/farmacovigilancia.ts");
  const { plantillaContingencia } = await import(
    "../src/lib/types/contingencia.ts"
  );
  const { hoyChile } = await import("../src/lib/validation/recetas.ts");
  const momento = new Date(Date.now() - 5_000);
  const dia = hoyChile(momento);
  const fechaLote = new Date(Date.now() + 30 * 86_400_000);
  const pdf = new TextEncoder().encode(
    "%PDF-1.4\nEvidencia ficticia de la simulación\n%%EOF",
  );
  assert.equal(
    (
      await leerArchivo(
        new Request("http://localhost", {
          method: "POST",
          headers: { "Content-Type": "application/pdf" },
          body: "texto disfrazado",
        }),
      )
    ).estado,
    415,
  );
  const csv = (campos) =>
    campos.map((campo) => `"${String(campo).replaceAll('"', '""')}"`).join(";");

  for (const farmacia of ["privada", "asistencial"]) {
    const db = pharmacyDb(farmacia);
    const privada = farmacia === "privada";
    try {
      const sucursal = privada
        ? await db.sucursal.create({
            data: { nombre: "Prueba de contingencia" },
          })
        : null;
      const rol = await db.rol.upsert({
        where: { nombre: "Administrador" },
        create: { nombre: "Administrador" },
        update: {},
      });
      const user = await db.usuario.create({
        data: {
          nombre: "Referente de prueba",
          rut: "11111111-1",
          email: "referente@example.invalid",
          password: "fixture",
          rolId: rol.id,
          sucursalId: sucursal?.id,
        },
        include: { rol: true },
      });
      const ubicacion = await db.ubicacionInventario.create({
        data: {
          nombre: "Bodega de prueba",
          tipo: "BODEGA",
          ...(privada && { sucursalId: sucursal.id }),
        },
      });
      const medicamento = await db.medicamento.create({
        data: {
          nombre: "Medicamento de prueba",
          condicionVenta: "VENTA_DIRECTA",
          precioVenta: 1000,
        },
      });
      const lote = await db.lote.create({
        data: {
          medicamentoId: medicamento.id,
          numeroLote: "FICTICIO",
          fechaVencimiento: fechaLote,
          ...(privada && {
            estado: "APTO",
            rotuloVencimiento: fechaLote.toISOString().slice(0, 10),
          }),
        },
      });
      const stock = await db.stock.create({
        data: {
          cantidad: 8,
          loteId: lote.id,
          ubicacionId: ubicacion.id,
          ...(privada && { fechaRecepcion: momento }),
        },
      });
      const programa = privada
        ? null
        : await db.programaSalud.create({
            data: {
              nombre: "Programa ficticio",
              codigo: "TEST",
              tipo: "CRONICO",
              medicamentos: {
                create: { medicamentoId: medicamento.id, cuotaMensual: 4 },
              },
            },
          });
      if (programa) {
        const paciente = await db.paciente.findUnique({
          where: { rut: "12.345.678-5" },
        });
        await db.inscripcionPrograma.create({
          data: {
            pacienteId: paciente.id,
            programaId: programa.id,
            desde: new Date(`${dia}T00:00:00Z`),
          },
        });
      }
      const fila = (folio, cantidad, existente = "") =>
        csv([
          folio,
          momento.toISOString(),
          medicamento.id,
          ubicacion.id,
          lote.numeroLote,
          cantidad,
          existente,
          ...(privada
            ? [sucursal.id, "DEBITO", cantidad * 1000, "", 0, "", ""]
            : [
                "12.345.678-5",
                programa.id,
                dia,
                "RX-TEST",
                "11.111.111-1",
                'Profesional "Prueba"',
                "",
                "",
                "",
              ]),
        ]);
      const leer = (filaCsv) =>
        leerPlanilla(farmacia, plantillaContingencia(farmacia) + filaCsv)[0];
      const op = leer(fila("CAIDA-01", 2));
      assert.equal(
        (await conciliar(farmacia, user, op, false)).estado,
        "POR_CONCILIAR",
      );
      assert.equal(
        (await db.stock.findUniqueOrThrow({ where: { id: stock.id } }))
          .cantidad,
        8,
      );
      const [uno, dos] = await Promise.all([
        conciliar(farmacia, user, op, true),
        conciliar(farmacia, user, op, true),
      ]);
      const conciliada = [uno, dos].find((r) => r.estado === "CONCILIADA");
      assert.ok(conciliada, JSON.stringify([uno, dos]));
      assert.equal(
        (await conciliar(farmacia, user, op, true)).estado,
        "REGISTRADA",
      );
      assert.equal(
        (await conciliar(farmacia, user, leer(fila("CAIDA-01", 3)), true))
          .estado,
        "REVISAR",
      );
      assert.equal(
        (
          await conciliar(
            farmacia,
            user,
            leer(fila("CAIDA-02", 2, conciliada.operacionId)),
            true,
          )
        ).estado,
        "REVISAR",
      );
      assert.equal(
        (await db.stock.findUniqueOrThrow({ where: { id: stock.id } }))
          .cantidad,
        6,
      );

      const ficha = datosRam.parse({
        sucursalId: sucursal?.id,
        medicamentoId: medicamento.id,
        pacienteRef: "Paciente ficticio",
        conocidaEn: momento.toISOString(),
        observadaEn: momento.toISOString(),
        reaccion: "Reacción ficticia para la simulación",
        seriedad: "POR_EVALUAR",
      });
      const caso = await registrarCaso(farmacia, user, ficha);
      assert.equal(
        (await db.casoRam.findUniqueOrThrow({ where: { id: caso.id } })).loteId,
        null,
      );
      const sinPermiso = {
        ...user,
        rol: { ...user.rol, nombre: "Prueba sin permiso", permisos: [] },
      };
      assert.throws(() => accesoRam(farmacia, sinPermiso), /no tiene acceso/);
      assert.deepEqual(
        await autorizarAdjunto(farmacia, sinPermiso, "CASO_RAM", caso.id),
        { estado: 403 },
      );
      await actualizarCaso(farmacia, user, caso.id, {
        accion: "ASIGNAR",
        version: 1,
        referenteId: user.id,
      });
      await assert.rejects(
        actualizarCaso(farmacia, user, caso.id, {
          accion: "LISTA",
          version: 2,
        }),
        /Completa/,
      );
      await actualizarCaso(farmacia, user, caso.id, {
        accion: "EDITAR",
        version: 2,
        datos: {
          ...ficha,
          operacionId: conciliada.operacionId,
          administradaEn: momento.toISOString(),
          seriedad: "NO_SERIA",
          evolucion: "Evolución ficticia registrada.",
        },
      });
      assert.equal(
        (await db.casoRam.findUniqueOrThrow({ where: { id: caso.id } })).loteId,
        lote.id,
      );
      await actualizarCaso(farmacia, user, caso.id, {
        accion: "LISTA",
        version: 3,
      });
      await assert.rejects(
        actualizarCaso(farmacia, user, caso.id, {
          accion: "NOTIFICAR",
          version: 4,
        }),
        /folio simulado/,
      );
      await assert.rejects(
        actualizarCaso(farmacia, user, caso.id, {
          accion: "NOTIFICAR",
          version: 4,
          adjuntoId: randomUUID(),
        }),
        /adjunto de este caso/,
      );
      assert.deepEqual(
        await autorizarAdjunto(farmacia, user, "CASO_RAM", caso.id, true),
        { sucursalId: sucursal?.id ?? null },
      );
      const archivo = await db.adjuntoPrivado.create({
        data: {
          tipo: "CASO_RAM",
          entidadId: caso.id,
          sucursalId: sucursal?.id,
          creadoPor: user.id,
          tamano: pdf.length,
          mime: "application/pdf",
          contenido: pdf,
          revisarDesde: fechaLote,
        },
      });
      await actualizarCaso(farmacia, user, caso.id, {
        accion: "NOTIFICAR",
        version: 4,
        adjuntoId: archivo.id,
      });
      await actualizarCaso(farmacia, user, caso.id, {
        accion: "SEGUIMIENTO",
        version: 5,
        nota: "Seguimiento ficticio de la prueba",
      });
      await actualizarCaso(farmacia, user, caso.id, {
        accion: "CERRAR",
        version: 6,
        nota: "Cierre ficticio de la prueba",
      });
      await assert.rejects(
        actualizarCaso(farmacia, user, caso.id, {
          accion: "SEGUIMIENTO",
          version: 7,
          nota: "Ya cerrado",
        }),
        /cerrado/,
      );
      assert.equal(
        await db.seguimientoRam.count({ where: { casoId: caso.id } }),
        7,
      );
      assert.equal(
        await db.eventoAuditoria.count({
          where: { entidad: "CASO_RAM", motivo: "NOTIFICACION_SIMULADA" },
        }),
        1,
      );
      console.log(
        `${farmacia}: contingencia sin doble descuento y RAM desde lote pendiente hasta cierre con evidencia.`,
      );
    } finally {
      await db.$disconnect();
    }
  }
}
