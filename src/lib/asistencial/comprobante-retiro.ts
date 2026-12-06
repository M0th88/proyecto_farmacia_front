import "server-only";
import { prismaAsistencial as db } from "@/lib/db/prisma-asistencial";

const medicamento = {
  select: { nombre: true, concentracion: true, formaFarmaceutica: true },
} as const;

export async function comprobanteRetiro(id: number) {
  const retiro = await db.dispensacion.findUnique({
    where: { id },
    select: {
      id: true,
      creadaEn: true,
      paciente: { select: { nombre: true, rut: true } },
      programa: { select: { nombre: true } },
      folioReceta: true,
      fechaReceta: true,
      medicoNombre: true,
      retiraNombre: true,
      retiraParentesco: true,
      pendienteId: true,
      solicitudes: {
        select: {
          medicamentoId: true,
          medicamento,
          prescrita: true,
          solicitada: true,
          indicacion: true,
          saldoComprobante: true,
        },
      },
      detalles: {
        select: { medicamentoId: true, medicamento, cantidad: true },
      },
    },
  });
  if (!retiro) return null;

  const totales = new Map<number, number>();
  for (const d of retiro.detalles)
    totales.set(
      d.medicamentoId,
      (totales.get(d.medicamentoId) ?? 0) + d.cantidad,
    );
  const productos = new Map(
    retiro.detalles.map((d) => [d.medicamentoId, d.medicamento]),
  );
  const solicitudes = new Map(
    retiro.solicitudes.map((s) => [s.medicamentoId, s]),
  );
  for (const s of retiro.solicitudes)
    productos.set(s.medicamentoId, s.medicamento);

  // Las entregas hechas antes de guardar saldos en el comprobante se reconstruyen
  // con los movimientos de su misma solicitud hasta el folio consultado.
  const saldosAnteriores = new Map<number, number>();
  if (retiro.pendienteId && !retiro.solicitudes.length) {
    const [origen, salidas] = await Promise.all([
      db.dispensacionSolicitud.findMany({
        where: { dispensacionId: retiro.pendienteId },
        select: { medicamentoId: true, solicitada: true },
      }),
      db.dispensacionDetalle.groupBy({
        by: ["medicamentoId"],
        where: {
          dispensacion: {
            OR: [
              { id: retiro.pendienteId },
              { pendienteId: retiro.pendienteId, id: { lte: id } },
            ],
          },
        },
        _sum: { cantidad: true },
      }),
    ]);
    const acumuladas = new Map(
      salidas.map((d) => [d.medicamentoId, d._sum.cantidad ?? 0]),
    );
    for (const s of origen)
      saldosAnteriores.set(
        s.medicamentoId,
        s.solicitada - (acumuladas.get(s.medicamentoId) ?? 0),
      );
  }

  const lineas = [...productos]
    .map(([medicamentoId, producto]) => {
      const solicitud = solicitudes.get(medicamentoId);
      const entregada = totales.get(medicamentoId) ?? 0;
      return {
        medicamentoId,
        nombre: [
          producto.nombre,
          producto.concentracion,
          producto.formaFarmaceutica,
        ]
          .filter(Boolean)
          .join(" · "),
        prescrita: solicitud?.prescrita ?? null,
        indicacion: solicitud?.indicacion ?? null,
        solicitada: solicitud?.solicitada ?? null,
        entregada,
        pendiente: solicitud
          ? (solicitud.saldoComprobante ?? solicitud.solicitada - entregada)
          : (saldosAnteriores.get(medicamentoId) ?? null),
      };
    })
    .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));

  return { ...retiro, lineas, huboEntrega: totales.size > 0 };
}
