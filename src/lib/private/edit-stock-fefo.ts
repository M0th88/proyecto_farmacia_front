import "server-only";
import { Prisma } from "@/generated/privada/client";
import { prismaPrivada } from "@/lib/db/prisma-privada";
import { requireBranch, requireLocalLot } from "@/lib/private/branch-access";
import { registrarMovimientoStock } from "@/lib/private/controlados";
import type { StockEdit } from "@/lib/types/stock-y-lotes";
import { stockDate, stockExpiry } from "./stock-dates";

export async function editStock(
  input: StockEdit,
  userId: number,
  sucursalId: number | undefined,
) {
  requireBranch(sucursalId);
  if (input.fechaFabricacion > stockDate(new Date()))
    throw new Error("La fecha de fabricación no puede estar en el futuro.");
  return prismaPrivada.$transaction(
    async (tx) => {
      const lot = await tx.lote.findUnique({ where: { id: input.loteId } });
      if (!lot) throw new Error("El lote ya no existe.");
      if (["RETIRADO_ALERTA", "DETERIORADO"].includes(lot.estado))
        throw new Error(
          "El lote está retirado o deteriorado. No admite modificaciones desde la edición de stock.",
        );
      const stock = input.stockId
        ? await tx.stock.findUnique({
            where: { id: input.stockId },
            include: { ubicacion: true },
          })
        : null;
      if (
        input.stockId &&
        (!stock ||
          stock.loteId !== lot.id ||
          stock.cantidad !== input.cantidadAnterior)
      )
        throw new Error(
          "El stock cambió o ya no existe. Actualiza la tabla antes de editar.",
        );
      if (stock && input.cantidad < (stock.cantidadBloqueada ?? 0))
        throw new Error(
          "La cantidad no puede quedar por debajo de las unidades en cuarentena.",
        );
      if (stock) requireBranch(sucursalId, stock.ubicacion.sucursalId);
      if (stock && input.cantidad > stock.cantidad) {
        const producto = await tx.medicamento.findUnique({
          where: { id: lot.medicamentoId },
          select: { frioMinimo: true },
        });
        if (typeof producto?.frioMinimo === "number")
          throw new Error(
            "Para sumar existencias refrigeradas, usa Añadir stock y registra la temperatura de recepción.",
          );
      }
      const cambiaVencimiento =
        stockDate(lot.fechaVencimiento) !== input.fechaVencimiento;
      const cambiaNumero = lot.numeroLote !== input.numeroLote;
      const cambiaFabricacion =
        (lot.fechaFabricacion ? stockDate(lot.fechaFabricacion) : "") !==
        input.fechaFabricacion;
      if (!stock || cambiaVencimiento || cambiaNumero || cambiaFabricacion)
        await requireLocalLot(tx, sucursalId, lot.id);
      if (cambiaVencimiento || cambiaNumero || cambiaFabricacion)
        await tx.lote.update({
          where: { id: lot.id },
          data: {
            numeroLote: input.numeroLote,
            fechaFabricacion: new Date(`${input.fechaFabricacion}T12:00:00Z`),
            fechaVencimiento: stockExpiry(input.fechaVencimiento),
            ...(cambiaVencimiento || cambiaNumero
              ? {
                  estado: "PENDIENTE_REVISION",
                  rotuloVencimiento: input.fechaVencimiento,
                  precisionVencimiento: "DIA",
                }
              : {}),
          },
        });
      if (stock)
        await tx.stock.update({
          where: { id: stock.id },
          data: { cantidad: input.cantidad },
        });
      await registrarMovimientoStock(tx, {
        tipo: "AJUSTE",
        cantidad: stock ? input.cantidad - stock.cantidad : 0,
        loteId: lot.id,
        usuarioId: userId,
        ubicacionId: stock?.ubicacionId,
        origen: "EDICION_STOCK",
        motivo: `Edición por usuario #${userId} · ${stock?.ubicacion.nombre ?? "Lote sin ubicación"} · Stock ${stock?.cantidad ?? 0} → ${input.cantidad} · Lote ${lot.numeroLote} → ${input.numeroLote} · Fabricación ${lot.fechaFabricacion ? stockDate(lot.fechaFabricacion) : "Sin fecha"} → ${input.fechaFabricacion} · Vencimiento ${stockDate(lot.fechaVencimiento)} → ${input.fechaVencimiento} · ${input.motivo}`,
      });
      return { success: true };
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
  );
}
