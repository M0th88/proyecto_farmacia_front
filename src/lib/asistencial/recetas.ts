import "server-only";
import { createHash } from "node:crypto";
import { Prisma } from "@/generated/asistencial/client";
import { registrarEvento } from "@/lib/auditoria/eventos";
import { prismaAsistencial as db } from "@/lib/db/prisma-asistencial";
import { diaDb, fechaVencimientoAsistencial } from "@/lib/private/stock-dates";
import {
  problemaVigenciaAsistencial,
  type RecetaAsistencialInput,
  type SolicitudDispensacionInput,
} from "@/lib/validation/dispensacion";
import { hoyChile } from "@/lib/validation/recetas";
import {
  DispensacionError,
  inscripcionVigente,
  registrarDispensacion,
  stockDisponible,
} from "./dispensacion";

type Tx = Prisma.TransactionClient;
const dia = fechaVencimientoAsistencial;
const porMedicamento = (
  a: { medicamentoId: number },
  b: { medicamentoId: number },
) => a.medicamentoId - b.medicamentoId;

export function registrarReceta(
  input: RecetaAsistencialInput,
  usuarioId: number,
) {
  return db.$transaction(
    async (tx) => {
      const { pacienteRut, lineas, emitidaEn, vigenteHasta, ...datos } = input;
      const paciente = await tx.paciente.findUnique({
        where: { rut: pacienteRut },
        select: { id: true },
      });
      if (!paciente)
        throw new DispensacionError("El paciente no está registrado.");
      const where = {
        pacienteId_folio: { pacienteId: paciente.id, folio: datos.folio },
      };
      const previa = await tx.recetaAsistencial.findUnique({
        where,
        include: {
          lineas: {
            select: { medicamentoId: true, prescrita: true, indicacion: true },
            orderBy: { medicamentoId: "asc" },
          },
        },
      });
      if (previa) {
        const iguales = [...lineas]
          .sort(porMedicamento)
          .every(
            (linea, i) =>
              linea.medicamentoId === previa.lineas[i]?.medicamentoId &&
              linea.prescrita === previa.lineas[i].prescrita &&
              linea.indicacion === previa.lineas[i].indicacion,
          );
        if (
          iguales &&
          lineas.length === previa.lineas.length &&
          previa.programaId === datos.programaId &&
          previa.tipo === datos.tipo &&
          previa.medicoRut === datos.medicoRut &&
          previa.medicoNombre === datos.medicoNombre &&
          dia(previa.emitidaEn) === emitidaEn &&
          dia(previa.vigenteHasta) === vigenteHasta
        )
          return { id: previa.id };
        throw new DispensacionError(
          "Ese identificador ya corresponde a una receta del paciente.",
        );
      }
      const hoy = hoyChile();
      const problema = problemaVigenciaAsistencial(
        emitidaEn,
        vigenteHasta,
        hoy,
      );
      if (problema) throw new DispensacionError(problema);
      const historica = await tx.dispensacion.findFirst({
        where: {
          pacienteId: paciente.id,
          recetaId: null,
          folioReceta: { equals: datos.folio, mode: "insensitive" },
        },
        select: { id: true },
      });
      if (historica)
        throw new DispensacionError(
          "El folio figura en el historial anterior. Revisa esa entrega con el referente antes de registrar una nueva receta.",
        );
      const inscripcion = await inscripcionVigente(
        tx,
        paciente.id,
        datos.programaId,
        hoy,
      );
      const cubiertos = new Set(
        inscripcion.programa.medicamentos.map((m) => m.medicamentoId),
      );
      if (lineas.some((l) => !cubiertos.has(l.medicamentoId)))
        throw new DispensacionError(
          "La receta contiene un medicamento fuera del programa.",
        );
      const activos = await tx.medicamento.count({
        where: { activo: true, id: { in: lineas.map((l) => l.medicamentoId) } },
      });
      if (activos !== lineas.length)
        throw new DispensacionError(
          "La receta contiene un medicamento inactivo.",
        );
      const receta = await tx.recetaAsistencial.create({
        data: {
          ...datos,
          pacienteId: paciente.id,
          registradaPor: usuarioId,
          emitidaEn: diaDb(emitidaEn),
          vigenteHasta: diaDb(vigenteHasta),
          lineas: { create: lineas },
        },
        select: { id: true },
      });
      await registrarEvento(tx, "asistencial", usuarioId, {
        accion: "CREAR",
        entidad: "RECETA",
        entidadId: receta.id,
        motivo: "FICHA",
      });
      return receta;
    },
    { isolationLevel: "Serializable" },
  );
}

export async function recetasPaciente(rut: string, id?: number) {
  const recetas = await db.recetaAsistencial.findMany({
    where: { paciente: { rut }, ...(id && { id }) },
    include: {
      lineas: {
        include: {
          medicamento: {
            select: { nombre: true, condicionVenta: true, controlLegal: true },
          },
          revisiones: {
            orderBy: { id: "desc" },
            take: 1,
            select: { documento: true, clase: true },
          },
        },
        orderBy: { medicamentoId: "asc" },
      },
    },
    orderBy: { id: "desc" },
    take: 50,
  });
  return recetas.map((r) => ({
    id: r.id,
    folio: r.folio,
    programaId: r.programaId,
    tipo: r.tipo,
    medicoRut: r.medicoRut,
    medicoNombre: r.medicoNombre,
    emitidaEn: dia(r.emitidaEn),
    vigenteHasta: dia(r.vigenteHasta),
    lineas: r.lineas.map((l) => ({
      medicamentoId: l.medicamentoId,
      medicamento: l.medicamento.nombre,
      condicionVenta: l.medicamento.condicionVenta,
      controlLegal: l.medicamento.controlLegal,
      revisada: l.revisiones.some(
        (r) =>
          r.documento === l.medicamento.condicionVenta &&
          r.clase === l.medicamento.controlLegal,
      ),
      prescrita: l.prescrita,
      entregada: l.entregada,
      saldo: l.prescrita - l.entregada,
      indicacion: l.indicacion,
      pendiente: l.pendiente,
      motivo: l.motivo,
      proximoPaso: l.proximoPaso,
    })),
  }));
}
export type RecetaParaDispensar = Awaited<
  ReturnType<typeof recetasPaciente>
>[number];

export async function pendientesDispensacion(
  pagina: number,
  resueltos: boolean,
) {
  const porPagina = 30;
  const filas = await db.recetaAsistencialLinea.findMany({
    where: resueltos
      ? { pendiente: 0, resueltoEn: { not: null } }
      : { pendiente: { gt: 0 } },
    orderBy: [
      resueltos ? { resueltoEn: "desc" } : { pendienteDesde: "asc" },
      { recetaId: "asc" },
      { medicamentoId: "asc" },
    ],
    skip: pagina * porPagina,
    take: porPagina + 1,
    include: {
      receta: {
        include: {
          paciente: { select: { nombre: true, rut: true } },
          programa: { select: { nombre: true } },
        },
      },
      medicamento: { select: { nombre: true } },
    },
  });
  const visibles = filas.slice(0, porPagina);
  const ids = [
    ...new Set(
      visibles
        .flatMap((l) => [l.responsableId, l.resueltoPor])
        .filter((id): id is number => id !== null),
    ),
  ];
  const usuarios = await db.usuario.findMany({
    where: { id: { in: ids } },
    select: { id: true, nombre: true, apellido: true },
  });
  const nombres = new Map(
    usuarios.map((u) => [
      u.id,
      [u.nombre, u.apellido].filter(Boolean).join(" "),
    ]),
  );
  const nombre = (id: number | null) =>
    id === null ? null : (nombres.get(id) ?? `Usuario #${id}`);
  return {
    siguiente: filas.length > porPagina,
    filas: visibles.map((l) => ({
      recetaId: l.recetaId,
      folio: l.receta.folio,
      medicamentoId: l.medicamentoId,
      medicamento: l.medicamento.nombre,
      paciente: l.receta.paciente,
      programa: l.receta.programa.nombre,
      pendiente: l.pendiente,
      motivo: l.motivo,
      proximoPaso: l.proximoPaso,
      vigenteHasta: dia(l.receta.vigenteHasta),
      pendienteDesde: l.pendienteDesde?.toISOString() ?? null,
      responsable: nombre(l.responsableId),
      resueltoEn: l.resueltoEn?.toISOString() ?? null,
      resueltoPor: nombre(l.resueltoPor),
    })),
  };
}
export type BandejaPendientes = Awaited<
  ReturnType<typeof pendientesDispensacion>
>;

async function recuperarSolicitud(
  tx: Tx,
  input: SolicitudDispensacionInput,
  usuarioId: number,
  huella: string,
) {
  const anterior = await tx.dispensacion.findUnique({
    where: { claveOperacion: input.claveOperacion },
    select: { id: true, usuarioId: true, huellaSolicitud: true },
  });
  if (!anterior) return null;
  if (anterior.usuarioId !== usuarioId || anterior.huellaSolicitud !== huella)
    throw new DispensacionError(
      "La clave ya corresponde a otro registro. Consulta el historial.",
    );
  return { id: anterior.id };
}

export async function registrarSolicitud(
  input: SolicitudDispensacionInput,
  usuarioId: number,
  puedeControlar = false,
) {
  const items = [...input.items].sort(porMedicamento);
  const huella = createHash("sha256")
    .update(JSON.stringify({ ...input, items }))
    .digest("hex");
  try {
    return await db.$transaction(
      async (tx) => {
        const anterior = await recuperarSolicitud(tx, input, usuarioId, huella);
        if (anterior) return anterior;
        const hoy = hoyChile();
        const receta = await tx.recetaAsistencial.findFirst({
          where: { id: input.recetaId, paciente: { rut: input.pacienteRut } },
          include: { lineas: true },
        });
        if (!receta)
          throw new DispensacionError(
            "Selecciona una receta de este paciente.",
          );
        const problema = problemaVigenciaAsistencial(
          dia(receta.emitidaEn),
          dia(receta.vigenteHasta),
          hoy,
        );
        if (problema) throw new DispensacionError(problema);
        const stock = await stockDisponible(
          tx,
          items.map((i) => i.medicamentoId),
          hoy,
        );
        const cantidades = new Map<number, number>();
        for (const s of stock)
          cantidades.set(
            s.lote.medicamentoId,
            (cantidades.get(s.lote.medicamentoId) ?? 0) + s.disponible,
          );
        const lineas = new Map(receta.lineas.map((l) => [l.medicamentoId, l]));
        const ahora = new Date();
        const solicitudes = [];
        for (const item of items) {
          const anterior = lineas.get(item.medicamentoId);
          if (!anterior)
            throw new DispensacionError(
              "El medicamento no pertenece a esta receta.",
            );
          const saldo = anterior.prescrita - anterior.entregada;
          if (item.solicitada > saldo)
            throw new DispensacionError(
              `La solicitud supera el saldo de la receta. Quedan ${saldo} unidades para el medicamento #${item.medicamentoId}.`,
            );
          if (item.solicitada < anterior.pendiente)
            throw new DispensacionError(
              "Conserva las unidades del pendiente al retomarlo. Indica cuántas entregarás en esta atención.",
            );
          const pendiente = item.solicitada - item.cantidad;
          const disponible = cantidades.get(item.medicamentoId) ?? 0;
          if (
            pendiente &&
            item.motivo === "FALTA_STOCK" &&
            disponible >= item.solicitada
          )
            throw new DispensacionError(
              "Hay stock apto para la cantidad solicitada. Actualiza la ficha o selecciona el motivo correspondiente.",
            );
          await tx.recetaAsistencialLinea.update({
            where: {
              recetaId_medicamentoId: {
                recetaId: receta.id,
                medicamentoId: item.medicamentoId,
              },
            },
            data: {
              entregada: { increment: item.cantidad },
              pendiente,
              ...(pendiente > 0
                ? {
                    motivo: item.motivo,
                    proximoPaso: item.proximoPaso,
                    pendienteDesde:
                      anterior.pendiente > 0 ? anterior.pendienteDesde : ahora,
                    responsableId: usuarioId,
                    resueltoEn: null,
                    resueltoPor: null,
                  }
                : anterior.pendiente > 0
                  ? { resueltoEn: ahora, resueltoPor: usuarioId }
                  : {}),
            },
          });
          solicitudes.push({
            medicamentoId: item.medicamentoId,
            solicitada: item.solicitada,
            pendiente,
            disponible,
            motivo: pendiente ? item.motivo : null,
            proximoPaso: pendiente ? item.proximoPaso : null,
            prescrita: anterior.prescrita,
            indicacion: anterior.indicacion,
            saldoComprobante: saldo - item.cantidad,
          });
        }
        return registrarDispensacion(
          {
            claveOperacion: input.claveOperacion,
            pacienteRut: input.pacienteRut,
            programaId: receta.programaId,
            receta: {
              folio: receta.folio,
              fecha: dia(receta.emitidaEn),
              medicoRut: receta.medicoRut,
              medicoNombre: receta.medicoNombre,
            },
            retira: input.retira,
            observaciones: input.observaciones,
            items,
          },
          usuarioId,
          {
            tx,
            receta: {
              id: receta.id,
              controlada: puedeControlar && input.controlada === true,
              huella,
              solicitudes,
              stock,
            },
          },
        );
      },
      { isolationLevel: "Serializable" },
    );
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      ["P2002", "P2034"].includes(error.code)
    ) {
      const anterior = await recuperarSolicitud(db, input, usuarioId, huella);
      if (anterior) return anterior;
    }
    throw error;
  }
}
