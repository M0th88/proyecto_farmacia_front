import "server-only";
import { prismaPrivada } from "@/lib/db/prisma-privada";

export function deleteWarehouseRecord(
  tipo: "sucursal" | "ubicacion",
  id: number,
) {
  return prismaPrivada.$transaction(async (tx) => {
    if (tipo === "sucursal") {
      const branch = await tx.$queryRaw<
        { id: number }[]
      >`SELECT id FROM "Sucursal" WHERE id = ${id} FOR UPDATE`;
      if (!branch.length) return "missing";
      const [location, user, sale, receta, rechazo, libro] = await Promise.all([
        tx.ubicacionInventario.findFirst({
          where: { sucursalId: id },
          select: { id: true },
        }),
        tx.usuario.findFirst({
          where: { sucursalId: id },
          select: { id: true },
        }),
        tx.venta.findFirst({ where: { sucursalId: id }, select: { id: true } }),
        tx.receta.findFirst({
          where: { sucursalId: id },
          select: { id: true },
        }),
        tx.rechazoReceta.findFirst({
          where: { sucursalId: id },
          select: { id: true },
        }),
        tx.registroControlado.findFirst({
          where: { sucursalId: id },
          select: { id: true },
        }),
      ]);
      if (location || user || sale || receta || rechazo || libro)
        return "in-use";
      await tx.sucursal.delete({ where: { id } });
    } else {
      const location = await tx.$queryRaw<
        { id: number }[]
      >`SELECT id FROM "UbicacionInventario" WHERE id = ${id} FOR UPDATE`;
      if (!location.length) return "missing";
      const [stock, movement, review, saleItem, equipo] = await Promise.all([
        tx.stock.findFirst({
          where: { ubicacionId: id },
          select: { id: true },
        }),
        tx.movimientoStock.findFirst({
          where: { ubicacionId: id },
          select: { id: true },
        }),
        tx.revisionInventario.findFirst({
          where: { ubicacionId: id },
          select: { id: true },
        }),
        tx.detalleVenta.findFirst({
          where: { ubicacionId: id },
          select: { id: true },
        }),
        tx.equipoFrio.findUnique({
          where: { ubicacionId: id },
          select: { id: true },
        }),
      ]);
      if (stock || movement || review || saleItem || equipo) return "in-use";
      await tx.ubicacionInventario.delete({ where: { id } });
    }
    return "deleted";
  });
}
