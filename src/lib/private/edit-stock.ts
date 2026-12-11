import "server-only";
import { Prisma } from "@/generated/privada/client";
import { registrarMovimientoAsistencial } from "@/lib/asistencial/movimientos";
import type { PharmacyDb } from "@/lib/db/pharmacy-db";
import { prismaPrivada } from "@/lib/db/prisma-privada";
import { esFiscalizado } from "@/lib/types/controlados";
import type { StockEdit } from "@/lib/types/stock-y-lotes";
import {
  diaDb,
  fechaVencimientoAsistencial,
  stockDate,
  stockExpiry,
  vencioEnAsistencial,
} from "./stock-dates";

export async function editStock(
  input: StockEdit,
  userId: number,
  db: PharmacyDb = prismaPrivada as unknown as PharmacyDb,
  puedeControlar = false,
) {
  const asistencial = db !== (prismaPrivada as unknown as PharmacyDb);
  const vencimiento = asistencial
    ? diaDb(input.fechaVencimiento)
    : stockExpiry(input.fechaVencimiento);
  const fechaRotulo = asistencial ? fechaVencimientoAsistencial : stockDate;
  if (input.fechaFabricacion > stockDate(new Date()))
    throw new Error("La fecha de fabricación no puede estar en el futuro.");
  return db.$transaction(
    async (tx) => {
      const lot = await tx.lote.findUnique({ where: { id: input.loteId } });
      if (!lot) throw new Error("El lote ya no existe.");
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
      if (
        asistencial &&
        (lot.numeroLote !== input.numeroLote ||
          fechaRotulo(lot.fechaVencimiento) !== input.fechaVencimiento)
      ) {
        const vinculos = await tx.lote.findUniqueOrThrow({
          where: { id: lot.id },
          select: {
            retiro: { select: { id: true } },
            _count: {
              select: {
                movimientos: true,
                remesas: true,
                dispensados: true,
                detallesVenta: true,
              },
            },
          },
        });
        if (vinculos.retiro || Object.values(vinculos._count).some(Boolean))
          throw new Error(
            "El rótulo de un lote con historial se conserva. Registra un ajuste de las existencias o una corrección de la entrega.",
          );
      }
      const cambiaCantidad = stock && input.cantidad !== stock.cantidad;
      const producto = cambiaCantidad
        ? await tx.medicamento.findUnique({ where: { id: lot.medicamentoId } })
        : null;
      if (
        asistencial &&
        producto &&
        esFiscalizado(producto.controlLegal) &&
        !puedeControlar
      )
        throw new Error("El ajuste requiere autorización de controlados.");
      if (stock && input.cantidad > stock.cantidad) {
        if (asistencial && vencioEnAsistencial(vencimiento))
          throw new Error("No se puede añadir stock a un lote vencido.");
        if (
          asistencial &&
          (await tx.retiroAsistencial.findUnique({ where: { loteId: lot.id } }))
        )
          throw new Error("No se puede añadir stock a un lote retirado.");
        if (typeof producto?.frioMinimo === "number")
          throw new Error(
            "Para sumar existencias refrigeradas, registra su temperatura desde Remesas.",
          );
      }
      await tx.lote.update({
        where: { id: lot.id },
        data: {
          numeroLote: input.numeroLote,
          fechaFabricacion: new Date(`${input.fechaFabricacion}T12:00:00Z`),
          fechaVencimiento: vencimiento,
        },
      });
      if (stock)
        await tx.stock.update({
          where: { id: stock.id },
          data: { cantidad: input.cantidad },
        });
      const movimiento = {
        tipo: "AJUSTE" as const,
        cantidad: stock ? input.cantidad - stock.cantidad : 0,
        loteId: lot.id,
        motivo: `Edición por usuario #${userId} · ${stock?.ubicacion.nombre ?? "Lote sin ubicación"} · Stock ${stock?.cantidad ?? 0} → ${input.cantidad} · Lote ${lot.numeroLote} → ${input.numeroLote} · Fabricación ${lot.fechaFabricacion ? stockDate(lot.fechaFabricacion) : "Sin fecha"} → ${input.fechaFabricacion} · Vencimiento ${fechaRotulo(lot.fechaVencimiento)} → ${input.fechaVencimiento} · ${input.motivo}`,
      };
      if (asistencial)
        await registrarMovimientoAsistencial(tx, {
          ...movimiento,
          origen: "AJUSTE",
          usuarioId: userId,
          ubicacionId: stock?.ubicacionId,
        });
      else await tx.movimientoStock.create({ data: movimiento });
      return { success: true };
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
  );
}
