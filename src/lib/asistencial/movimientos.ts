import "server-only";
import type { Prisma } from "@/generated/asistencial/client";

type Datos = Omit<
  Prisma.MovimientoStockUncheckedCreateInput,
  | "numeroLoteRotulo"
  | "vencimientoRotulo"
  | "controlLegal"
  | "ubicacionRotulo"
  | "destinoRotulo"
> & {
  usuarioId: number;
  origen: NonNullable<Prisma.MovimientoStockUncheckedCreateInput["origen"]>;
};

export async function registrarMovimientoAsistencial(
  tx: Prisma.TransactionClient,
  datos: Datos,
) {
  const [lote, ubicaciones] = await Promise.all([
    tx.lote.findUniqueOrThrow({
      where: { id: datos.loteId },
      select: {
        numeroLote: true,
        fechaVencimiento: true,
        medicamento: { select: { controlLegal: true } },
      },
    }),
    tx.ubicacionInventario.findMany({
      where: {
        id: {
          in: [datos.ubicacionId, datos.destinoId].filter(
            (v): v is number => typeof v === "number",
          ),
        },
      },
      select: { id: true, nombre: true },
    }),
  ]);
  return tx.movimientoStock.create({
    data: {
      ...datos,
      numeroLoteRotulo: lote.numeroLote,
      vencimientoRotulo: lote.fechaVencimiento,
      controlLegal: lote.medicamento.controlLegal,
      ubicacionRotulo: ubicaciones.find((u) => u.id === datos.ubicacionId)
        ?.nombre,
      destinoRotulo: ubicaciones.find((u) => u.id === datos.destinoId)?.nombre,
    },
  });
}
