import "server-only";
import type { Prisma } from "@/generated/asistencial/client";
import { registrarEvento } from "@/lib/auditoria/eventos";
import { prismaAsistencial as db } from "@/lib/db/prisma-asistencial";
import { fechaVencimientoAsistencial as dia } from "@/lib/private/stock-dates";
import { esFiscalizado } from "@/lib/types/controlados";
import {
  type OperacionAsistencial,
  requiereClasificacion,
} from "@/lib/types/trazabilidad-asistencial";
import { problemaVigenciaAsistencial } from "@/lib/validation/dispensacion";
import { hoyChile } from "@/lib/validation/recetas";
import { ErrorTrazabilidad } from "./operaciones-inventario";

type Operacion<T> = Extract<OperacionAsistencial, { accion: T }>;
type Tx = Prisma.TransactionClient;
const tipoInstitucional = (condicion: string) =>
  ["RECETA_RETENIDA", "RECETA_CHEQUE"].includes(condicion);

export function clasificarControlado(
  input: Operacion<"CLASIFICAR">,
  usuarioId: number,
) {
  return db.$transaction(
    async (tx) => {
      const medicamento = await tx.medicamento.findUnique({
        where: { id: input.medicamentoId },
      });
      if (!medicamento)
        throw new ErrorTrazabilidad("El medicamento no existe.");
      if (
        requiereClasificacion(medicamento.condicionVenta, input.clase) ||
        (esFiscalizado(input.clase) &&
          !tipoInstitucional(medicamento.condicionVenta))
      )
        throw new ErrorTrazabilidad(
          "Comprueba la condición de venta en la ficha antes de clasificar.",
        );
      await tx.medicamento.update({
        where: { id: medicamento.id },
        data: { controlLegal: input.clase, fuenteControl: input.referencia },
      });
      await registrarEvento(tx, "asistencial", usuarioId, {
        accion: "DECIDIR",
        entidad: "LIBRO_CONTROLADOS",
        entidadId: medicamento.id,
        motivo: "CLASIFICACION",
        datos: { clasificacion: input.clase },
      });
      return { id: medicamento.id };
    },
    { isolationLevel: "Serializable" },
  );
}

export function revisarRecetaInstitucional(
  input: Operacion<"REVISAR">,
  usuarioId: number,
) {
  return db.$transaction(
    async (tx) => {
      const linea = await tx.recetaAsistencialLinea.findUnique({
        where: {
          recetaId_medicamentoId: {
            recetaId: input.recetaId,
            medicamentoId: input.medicamentoId,
          },
        },
        include: { receta: true, medicamento: true },
      });
      if (
        !linea ||
        !linea.medicamento.activo ||
        !esFiscalizado(linea.medicamento.controlLegal) ||
        linea.medicamento.condicionVenta !== input.documento
      )
        throw new ErrorTrazabilidad(
          "La línea no corresponde a ese documento institucional y clasificación.",
        );
      const problema = problemaVigenciaAsistencial(
        dia(linea.receta.emitidaEn),
        dia(linea.receta.vigenteHasta),
        hoyChile(),
      );
      if (problema) throw new ErrorTrazabilidad(problema);
      const previa = await tx.revisionControlAsistencial.findUnique({
        where: {
          medicamentoId_documento_referencia: {
            medicamentoId: input.medicamentoId,
            documento: input.documento,
            referencia: input.referencia,
          },
        },
      });
      if (previa) {
        if (
          previa.recetaId === input.recetaId &&
          previa.clase === linea.medicamento.controlLegal
        )
          return { id: previa.id };
        throw new ErrorTrazabilidad(
          "La referencia institucional ya está vinculada a otra revisión.",
        );
      }
      const revision = await tx.revisionControlAsistencial.create({
        data: {
          recetaId: input.recetaId,
          medicamentoId: input.medicamentoId,
          documento: input.documento,
          referencia: input.referencia,
          clase: linea.medicamento.controlLegal,
          usuarioId,
        },
        select: { id: true },
      });
      await registrarEvento(tx, "asistencial", usuarioId, {
        accion: "DECIDIR",
        entidad: "RECETA",
        entidadId: input.recetaId,
        motivo: "REVISION",
        datos: {
          registroId: revision.id,
          clasificacion: linea.medicamento.controlLegal,
        },
      });
      return revision;
    },
    { isolationLevel: "Serializable" },
  );
}

export async function revisionesParaSalida(
  tx: Tx,
  medicamentos: number[],
  autorizacion?: { recetaId: number; controlada: boolean },
) {
  const revisiones = new Map<number, number>();
  if (!medicamentos.length) return revisiones;
  const productos = await tx.medicamento.findMany({
    where: { id: { in: medicamentos } },
    select: {
      id: true,
      nombre: true,
      condicionVenta: true,
      controlLegal: true,
    },
  });
  for (const p of productos) {
    if (requiereClasificacion(p.condicionVenta, p.controlLegal))
      throw new ErrorTrazabilidad(
        `${p.nombre}: falta confirmar la clasificación de control.`,
      );
    if (!esFiscalizado(p.controlLegal)) continue;
    if (!autorizacion?.controlada || !tipoInstitucional(p.condicionVenta))
      throw new ErrorTrazabilidad(
        `${p.nombre}: requiere el flujo de entrega controlada y su revisión institucional.`,
      );
    const revision = await tx.revisionControlAsistencial.findFirst({
      where: {
        recetaId: autorizacion.recetaId,
        medicamentoId: p.id,
        documento: p.condicionVenta,
        clase: p.controlLegal,
      },
      orderBy: { id: "desc" },
      select: { id: true },
    });
    if (!revision)
      throw new ErrorTrazabilidad(
        `${p.nombre}: registra la revisión del documento institucional antes de entregar.`,
      );
    revisiones.set(p.id, revision.id);
  }
  return revisiones;
}
