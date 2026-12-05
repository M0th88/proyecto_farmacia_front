import "server-only";
import type { z } from "zod";
import { Prisma } from "@/generated/privada/client";
import { registrarEvento } from "@/lib/auditoria/eventos";
import { prismaPrivada } from "@/lib/db/prisma-privada";
import type { RecetaPos } from "@/lib/types/recetas";
import {
  etiquetaTipoReceta,
  hoyChile,
  problemaLineasReceta,
  problemaReceta,
  recetaExigida,
  type revisionRecetaSchema,
  type TipoReceta,
} from "@/lib/validation/recetas";

const fecha = (date: Date) => date.toISOString().slice(0, 10);
const dateOnly = (day: string) => new Date(`${day}T00:00:00.000Z`);
const includeLineas = {
  lineas: { orderBy: { id: "asc" } },
} as const satisfies Prisma.RecetaInclude;
type RecetaConLineas = Prisma.RecetaGetPayload<{
  include: typeof includeLineas;
}>;
type Revision = z.infer<typeof revisionRecetaSchema>;

export class RecetaError extends Error {}

export function presentacionReceta(producto: {
  nombre: string;
  concentracion: string | null;
  formaFarmaceutica: string | null;
}) {
  return [producto.nombre, producto.concentracion, producto.formaFarmaceutica]
    .filter(Boolean)
    .join(" · ");
}

/** Incluye recetas nuevas sin venta y recetas históricas vinculadas a su venta. */
export function recetasEnSucursal(
  sucursalId?: number,
): Prisma.RecetaWhereInput {
  return sucursalId === undefined
    ? {}
    : { OR: [{ sucursalId }, { sucursalId: null, venta: { sucursalId } }] };
}

function paraPos(receta: RecetaConLineas): RecetaPos {
  return {
    id: receta.id,
    tipo: receta.tipo,
    pacienteRut: receta.pacienteRut,
    folio: receta.folio,
    vigenteHasta: fecha(receta.vigenteHasta),
    permiteParcial: receta.permiteParcial,
    lineas: receta.lineas.map((linea) => ({
      medicamentoId: linea.medicamentoId,
      presentacion: linea.presentacion,
      cantidadPrescrita: linea.cantidadPrescrita,
      cantidadDispensada: linea.cantidadDispensada,
    })),
  };
}

export async function consultarRecetaPos(
  id: number,
  sucursalId: number,
  pacienteRut: string,
) {
  const receta = await prismaPrivada.receta.findFirst({
    where: { id, sucursalId, pacienteRut, claveDocumento: { not: null } },
    include: includeLineas,
  });
  return receta ? paraPos(receta) : null;
}

export async function revisarReceta(input: Revision, usuarioId: number) {
  return prismaPrivada.$transaction(
    async (tx) => {
      const { sucursalId, referenciaDocumento } = input;
      if (
        !(await tx.sucursal.findUnique({
          where: { id: sucursalId },
          select: { id: true },
        }))
      )
        throw new RecetaError("Selecciona una sucursal válida.");
      if (input.resultado === "RECHAZADA") {
        const rechazo = await tx.rechazoReceta.create({
          data: {
            sucursalId,
            referenciaDocumento,
            motivo: input.motivo,
            revisadaPor: usuarioId,
          },
          select: { id: true },
        });
        await registrarEvento(tx, "privada", usuarioId, {
          accion: "DECIDIR",
          entidad: "RECETA",
          entidadId: rechazo.id,
          sucursalId,
          motivo: "RECHAZO",
        });
        return { resultado: "RECHAZADA" as const, id: rechazo.id };
      }

      const { receta, permiteParcial, lineas } = input;
      const problema = problemaReceta(receta, receta.tipo, hoyChile());
      if (problema) throw new RecetaError(problema);
      if (permiteParcial && receta.tipo !== "SIMPLE")
        throw new RecetaError(
          "Este flujo permite despachos parciales solo en recetas simples.",
        );
      if (
        new Set(lineas.map(({ medicamentoId }) => medicamentoId)).size !==
        lineas.length
      )
        throw new RecetaError(
          "Combina las cantidades repetidas de una misma presentación en una sola línea.",
        );
      const productos = await tx.medicamento.findMany({
        where: {
          id: { in: lineas.map((linea) => linea.medicamentoId) },
          activo: true,
        },
        select: {
          id: true,
          nombre: true,
          concentracion: true,
          formaFarmaceutica: true,
          condicionVenta: true,
        },
      });
      const porId = new Map(
        productos.map((producto) => [producto.id, producto]),
      );
      const prescritas = lineas.map((linea) => {
        const producto = porId.get(linea.medicamentoId);
        if (!producto || recetaExigida(producto.condicionVenta) !== receta.tipo)
          throw new RecetaError(
            "Selecciona presentaciones activas que correspondan al tipo de receta.",
          );
        return { ...linea, presentacion: presentacionReceta(producto) };
      });
      if (
        receta.folio &&
        (await tx.receta.findFirst({
          where: {
            tipo: receta.tipo,
            folio: { equals: receta.folio, mode: "insensitive" },
            ...(receta.tipo === "SIMPLE" && { medicoRut: receta.medicoRut }),
          },
          select: { id: true },
        }))
      )
        throw new RecetaError(
          "Ese folio ya está registrado. Consulta la receta original en Recetas.",
        );
      const claveDocumento = JSON.stringify(
        receta.folio
          ? [
              receta.tipo,
              receta.tipo === "SIMPLE" ? receta.medicoRut : null,
              receta.folio.toUpperCase(),
            ]
          : ["ARCHIVO", referenciaDocumento],
      );
      const creada = await tx.receta.create({
        data: {
          ...receta,
          sucursalId,
          claveDocumento,
          referenciaDocumento,
          permiteParcial,
          folio: receta.folio || null,
          observaciones: receta.observaciones || null,
          fechaEmision: dateOnly(receta.fechaEmision),
          vigenteHasta: dateOnly(receta.vigenteHasta),
          registradaPor: usuarioId,
          lineas: { create: prescritas },
        },
        include: includeLineas,
      });
      await registrarEvento(tx, "privada", usuarioId, {
        accion: "DECIDIR",
        entidad: "RECETA",
        entidadId: creada.id,
        sucursalId,
        motivo: "APROBACION",
      });
      return { resultado: "APROBADA" as const, receta: paraPos(creada) };
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
  );
}

export async function consumirRecetas(
  tx: Prisma.TransactionClient,
  sucursalId: number,
  recetaIds: number[],
  requeridas: { medicamentoId: number; tipo: TipoReceta; nombre: string }[],
  items: { medicamentoId: number; cantidad: number }[],
) {
  const vinculadas = new Map<
    number,
    { recetaId: number; recetaLineaId: number }
  >();
  if (!requeridas.length && !recetaIds.length) return vinculadas;
  const recetas = await tx.receta.findMany({
    where: { id: { in: recetaIds }, sucursalId, claveDocumento: { not: null } },
    include: includeLineas,
  });
  const porTipo = new Map(recetas.map((receta) => [receta.tipo, receta]));
  if (recetas.length !== recetaIds.length || porTipo.size !== recetas.length)
    throw new RecetaError(
      "Selecciona una receta revisada de esta sucursal por cada tipo requerido.",
    );
  if (new Set(recetas.map((receta) => receta.pacienteRut)).size > 1)
    throw new RecetaError(
      "Las recetas de este pedido deben corresponder al mismo paciente.",
    );
  const cantidades = new Map(
    items.map((item) => [item.medicamentoId, item.cantidad]),
  );
  const tipos = [...new Set(requeridas.map((item) => item.tipo))];
  for (const tipo of tipos) {
    const receta = porTipo.get(tipo);
    if (!receta)
      throw new RecetaError(
        `El pedido incluye productos que exigen ${etiquetaTipoReceta[tipo].toLowerCase()} revisada.`,
      );
    const problema = problemaReceta(
      {
        ...receta,
        fechaEmision: fecha(receta.fechaEmision),
        vigenteHasta: fecha(receta.vigenteHasta),
        folio: receta.folio ?? "",
        observaciones: receta.observaciones ?? "",
      },
      tipo,
      hoyChile(),
    );
    if (problema) throw new RecetaError(problema);
    const pedido = requeridas
      .filter((item) => item.tipo === tipo)
      .map((item) => ({
        ...item,
        cantidad: cantidades.get(item.medicamentoId)!,
      }));
    const error = problemaLineasReceta(receta, pedido);
    if (error) throw new RecetaError(error);
    for (const { medicamentoId, nombre, cantidad } of pedido) {
      const linea = receta.lineas.find(
        (linea) => linea.medicamentoId === medicamentoId,
      )!;
      if (linea.presentacion !== nombre)
        throw new RecetaError(
          `${nombre}: la presentación del catálogo cambió desde la revisión de la receta.`,
        );
      const updated = await tx.recetaLinea.updateMany({
        where: {
          id: linea.id,
          cantidadDispensada: { lte: linea.cantidadPrescrita - cantidad },
        },
        data: { cantidadDispensada: { increment: cantidad } },
      });
      if (updated.count !== 1)
        throw new RecetaError(
          "El saldo de la receta cambió. Consulta las cantidades antes de confirmar.",
        );
      vinculadas.set(medicamentoId, {
        recetaId: receta.id,
        recetaLineaId: linea.id,
      });
    }
  }
  if (porTipo.size !== tipos.length)
    throw new RecetaError(
      "Hay una receta que no corresponde a los productos del pedido.",
    );
  return vinculadas;
}
