import "server-only";
import { Prisma } from "@/generated/privada/client";
import { registrarMovimientoAsistencial } from "@/lib/asistencial/movimientos";
import type { PharmacyDb } from "@/lib/db/pharmacy-db";
import { prismaPrivada } from "@/lib/db/prisma-privada";
import type { StockEntry } from "@/lib/types/stock-y-lotes";
import {
  diaDb,
  fechaVencimientoAsistencial,
  stockDate,
  stockExpiry,
  vencioEnAsistencial,
} from "./stock-dates";

export async function addStock(
  input: StockEntry,
  userId: number,
  db: PharmacyDb = prismaPrivada as unknown as PharmacyDb,
) {
  const asistencial = db !== (prismaPrivada as unknown as PharmacyDb);
  const expires = asistencial
    ? diaDb(input.fechaVencimiento)
    : stockExpiry(input.fechaVencimiento);
  const vencido = (fecha: Date) =>
    asistencial ? vencioEnAsistencial(fecha) : fecha <= new Date();
  const fechaRotulo = asistencial ? fechaVencimientoAsistencial : stockDate;
  if (vencido(expires))
    throw new Error("No se puede añadir stock a un lote vencido.");
  if (input.fechaFabricacion && input.fechaFabricacion > stockDate(new Date()))
    throw new Error("La fecha de fabricación no puede estar en el futuro.");
  return db.$transaction(
    async (tx) => {
      const product = await tx.medicamento.findUnique({
        where: { id: input.medicamentoId },
      });
      if (!product?.activo)
        throw new Error("El producto no existe o está inactivo.");
      if (typeof product.frioMinimo === "number")
        throw new Error(
          "Registra las entradas refrigeradas desde Remesas para documentar la temperatura.",
        );
      let location = input.ubicacionId
        ? await tx.ubicacionInventario.findUnique({
            where: { id: input.ubicacionId },
          })
        : await tx.ubicacionInventario.findFirst({
            where: { nombre: input.ubicacionNombre, tipo: input.ubicacionTipo },
          });
      if (!location && input.ubicacionId)
        throw new Error(
          "La ubicación ya no existe. Actualiza e intenta nuevamente.",
        );
      location ??= await tx.ubicacionInventario.create({
        data: { nombre: input.ubicacionNombre, tipo: input.ubicacionTipo },
      });
      const lot = await tx.lote.upsert({
        where: {
          medicamentoId_numeroLote: {
            medicamentoId: input.medicamentoId,
            numeroLote: input.numeroLote,
          },
        },
        update: {},
        create: {
          medicamentoId: input.medicamentoId,
          numeroLote: input.numeroLote,
          fechaVencimiento: expires,
          fechaFabricacion: new Date(`${input.fechaFabricacion}T12:00:00Z`),
        },
      });
      if (
        fechaRotulo(lot.fechaVencimiento) !== input.fechaVencimiento ||
        (lot.fechaFabricacion &&
          stockDate(lot.fechaFabricacion) !== input.fechaFabricacion)
      )
        throw new Error(
          "El lote ya existe con otras fechas. Selecciona sus fechas registradas o usa otro número de lote.",
        );
      if (vencido(lot.fechaVencimiento))
        throw new Error("No se puede añadir stock a un lote vencido.");
      if (
        asistencial &&
        (await tx.retiroAsistencial.findUnique({ where: { loteId: lot.id } }))
      )
        throw new Error("No se puede añadir stock a un lote retirado.");
      if (!lot.fechaFabricacion) {
        await tx.lote.update({
          where: { id: lot.id },
          data: {
            fechaFabricacion: new Date(`${input.fechaFabricacion}T12:00:00Z`),
          },
        });
      }
      const stock = await tx.stock.upsert({
        where: {
          loteId_ubicacionId: { loteId: lot.id, ubicacionId: location.id },
        },
        create: {
          loteId: lot.id,
          ubicacionId: location.id,
          cantidad: input.cantidad,
        },
        update: { cantidad: { increment: input.cantidad } },
      });
      const movimiento = {
        tipo: "ENTRADA" as const,
        cantidad: input.cantidad,
        loteId: lot.id,
        motivo: `Entrada por usuario #${userId} · ${location.nombre}${input.motivo ? ` · ${input.motivo}` : ""}`,
      };
      if (asistencial)
        await registrarMovimientoAsistencial(tx, {
          ...movimiento,
          origen: "AJUSTE",
          usuarioId: userId,
          ubicacionId: location.id,
        });
      else await tx.movimientoStock.create({ data: movimiento });
      return { id: stock.id, cantidad: stock.cantidad };
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
  );
}
