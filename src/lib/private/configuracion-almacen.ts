import "server-only";
import { z } from "zod";
import type { Prisma } from "@/generated/privada/client";
import { requireBranch } from "./branch-access";

const id = z.number().int().positive();
const nombre = z.string().trim().min(2).max(100);

export const accionesAlmacen = [
  z.object({
    accion: z.literal("UBICACION_GEOGRAFICA"),
    id: id.optional(),
    nombre,
    sucursalIds: z
      .array(id)
      .max(500)
      .transform((ids) => [...new Set(ids)]),
  }),
  z.object({
    accion: z.literal("EDITAR_UBICACION"),
    ubicacionId: id,
    nombre,
    tipo: z.enum(["BODEGA", "VITRINA"]),
    sucursalId: id,
  }),
  z.object({
    accion: z.literal("ESTADO_ALMACEN"),
    tipo: z.enum(["sucursal", "ubicacion", "geografica"]),
    id,
    activa: z.boolean(),
  }),
] as const;

export type AccionAlmacen = z.infer<(typeof accionesAlmacen)[number]>;

export async function configurarAlmacen(
  tx: Prisma.TransactionClient,
  input: AccionAlmacen,
  scope: number | undefined,
) {
  if (input.accion === "UBICACION_GEOGRAFICA") {
    requireBranch(scope, null);
    const sucursales = await tx.sucursal.findMany({
      where: { id: { in: input.sucursalIds } },
      select: { id: true, activa: true },
    });
    if (sucursales.length !== input.sucursalIds.length)
      throw new Error("Una de las sucursales seleccionadas ya no existe.");
    const previa = input.id
      ? await tx.ubicacionGeografica.findUniqueOrThrow({
          where: { id: input.id },
        })
      : null;
    if (
      previa &&
      !previa.activa &&
      sucursales.some((sucursal) => sucursal.activa)
    )
      throw new Error(
        "Reactiva la ubicación geográfica antes de asignarle sucursales activas.",
      );
    const ubicacion = input.id
      ? await tx.ubicacionGeografica.update({
          where: { id: input.id },
          data: { nombre: input.nombre },
        })
      : await tx.ubicacionGeografica.create({ data: { nombre: input.nombre } });
    await tx.sucursal.updateMany({
      where: {
        ubicacionGeograficaId: ubicacion.id,
        id: { notIn: input.sucursalIds },
      },
      data: { ubicacionGeograficaId: null },
    });
    await tx.sucursal.updateMany({
      where: { id: { in: input.sucursalIds } },
      data: { ubicacionGeograficaId: ubicacion.id },
    });
    return;
  }
  if (input.accion === "EDITAR_UBICACION") {
    const ubicacion = await tx.ubicacionInventario.findUniqueOrThrow({
      where: { id: input.ubicacionId },
    });
    requireBranch(scope, ubicacion.sucursalId);
    requireBranch(scope, input.sucursalId);
    if (ubicacion.sucursalId && ubicacion.sucursalId !== input.sucursalId)
      throw new Error(
        "La bodega o vitrina ya pertenece a otra sucursal. Usa un traspaso físico para mover sus existencias.",
      );
    if (!ubicacion.sucursalId) await exigirSucursalActiva(tx, input.sucursalId);
    await tx.ubicacionInventario.update({
      where: { id: ubicacion.id },
      data: {
        nombre: input.nombre,
        tipo: input.tipo,
        sucursalId: input.sucursalId,
      },
    });
    return;
  }
  if (input.tipo === "geografica") {
    requireBranch(scope, null);
    if (
      !input.activa &&
      (await tx.sucursal.count({
        where: { ubicacionGeograficaId: input.id, activa: true },
      }))
    )
      throw new Error(
        "Desactiva o reasigna las sucursales activas antes de desactivar esta ubicación geográfica.",
      );
    await tx.ubicacionGeografica.update({
      where: { id: input.id },
      data: { activa: input.activa },
    });
  } else if (input.tipo === "sucursal") {
    requireBranch(scope, input.id);
    const sucursal = await tx.sucursal.findUniqueOrThrow({
      where: { id: input.id },
      include: { ubicacionGeografica: true },
    });
    if (
      input.activa &&
      sucursal.ubicacionGeografica &&
      !sucursal.ubicacionGeografica.activa
    )
      throw new Error(
        "Reactiva primero la ubicación geográfica o reasigna la sucursal.",
      );
    await tx.sucursal.update({
      where: { id: input.id },
      data: { activa: input.activa },
    });
  } else {
    const ubicacion = await tx.ubicacionInventario.findUniqueOrThrow({
      where: { id: input.id },
    });
    requireBranch(scope, ubicacion.sucursalId);
    if (input.activa) {
      if (!ubicacion.sucursalId)
        throw new Error(
          "Asigna una sucursal antes de activar la ubicación de inventario.",
        );
      await exigirSucursalActiva(tx, ubicacion.sucursalId);
    }
    await tx.ubicacionInventario.update({
      where: { id: input.id },
      data: { activa: input.activa },
    });
  }
}

export async function exigirSucursalActiva(
  tx: Prisma.TransactionClient,
  sucursalId: number,
) {
  const sucursal = await tx.sucursal.findUnique({ where: { id: sucursalId } });
  if (!sucursal?.activa) throw new Error("Selecciona una sucursal activa.");
  return sucursal;
}

export async function exigirUbicacionActiva(
  tx: Prisma.TransactionClient,
  ubicacionId: number,
) {
  const ubicacion = await tx.ubicacionInventario.findUnique({
    where: { id: ubicacionId },
    include: { sucursal: true },
  });
  if (!ubicacion?.activa || !ubicacion.sucursal?.activa)
    throw new Error(
      "Selecciona una bodega o vitrina activa de una sucursal activa.",
    );
  return ubicacion;
}
