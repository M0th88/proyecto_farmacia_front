import "server-only";
import { prismaPrivada } from "@/lib/db/prisma-privada";
import {
  etiquetasLibro,
  leyendaSimulacion,
  tipoDelta,
} from "@/lib/types/controlados";
import type { Reporte, rangoReporte } from "./reportes";

type Periodo = Exclude<ReturnType<typeof rangoReporte>, { error: string }>;

export async function reportesSimulacion(
  sucursalId: number,
  periodo: Periodo,
): Promise<Reporte[]> {
  const [sucursal, registros, anteriores] = await Promise.all([
    prismaPrivada.sucursal.findUnique({
      where: { id: sucursalId },
      select: { nombre: true },
    }),
    prismaPrivada.registroControlado.findMany({
      where: { sucursalId, creadoEn: { gte: periodo.gte, lt: periodo.lt } },
      orderBy: { id: "asc" },
      select: {
        id: true,
        medicamentoId: true,
        tipo: true,
        cantidad: true,
        saldo: true,
        creadoEn: true,
        referencia: true,
        ventaId: true,
        firmadoEn: true,
        medicamento: {
          select: {
            nombre: true,
            concentracion: true,
            formaFarmaceutica: true,
          },
        },
        receta: { select: { tipo: true, folio: true } },
        movimientoStock: { select: { lote: { select: { numeroLote: true } } } },
      },
    }),
    prismaPrivada.registroControlado.findMany({
      where: { sucursalId, creadoEn: { lt: periodo.gte } },
      orderBy: { id: "desc" },
      distinct: ["medicamentoId"],
      select: {
        medicamentoId: true,
        saldo: true,
        medicamento: {
          select: {
            nombre: true,
            concentracion: true,
            formaFarmaceutica: true,
          },
        },
      },
    }),
  ]);
  const presentacion = (med: {
    nombre: string;
    concentracion: string | null;
    formaFarmaceutica: string | null;
  }) =>
    [med.nombre, med.concentracion, med.formaFarmaceutica]
      .filter(Boolean)
      .join(" · ");
  const saldos = new Map(
    anteriores.map((r) => [
      r.medicamentoId,
      {
        producto: presentacion(r.medicamento),
        inicial: r.saldo,
        apertura: 0,
        entradas: 0,
        salidas: 0,
        ajustes: 0,
        final: r.saldo,
      },
    ]),
  );
  const fecha = new Intl.DateTimeFormat("es-CL", {
    timeZone: "America/Santiago",
    dateStyle: "short",
  });
  const filas = registros.map((r) => {
    const saldo = saldos.get(r.medicamentoId) ?? {
      producto: presentacion(r.medicamento),
      inicial: 0,
      apertura: 0,
      entradas: 0,
      salidas: 0,
      ajustes: 0,
      final: 0,
    };
    const delta = tipoDelta(r.tipo, r.cantidad);
    if (r.tipo === "APERTURA") saldo.apertura += r.cantidad;
    else if (r.tipo === "AJUSTE") saldo.ajustes += delta;
    else if (delta > 0) saldo.entradas += delta;
    else saldo.salidas -= delta;
    saldo.final = r.saldo;
    saldos.set(r.medicamentoId, saldo);
    return {
      numero: r.id,
      fecha: fecha.format(r.creadoEn),
      producto: saldo.producto,
      movimiento: etiquetasLibro[r.tipo],
      cantidad: delta,
      saldo: r.saldo,
      lote: r.movimientoStock?.lote.numeroLote ?? "",
      referencia: r.referencia ?? "",
      folio: r.receta?.tipo === "CHEQUE" ? (r.receta.folio ?? "") : "",
      venta: r.ventaId,
      revision: r.firmadoEn ? "Revisado" : "Pendiente",
    };
  });
  const subtitulo = `${leyendaSimulacion} · ${sucursal?.nombre ?? "Sucursal"} · ${periodo.desde} a ${periodo.hasta}`;
  return [
    {
      titulo: "Resumen de saldos",
      subtitulo,
      columnas: [
        { clave: "producto", titulo: "Presentación", ancho: 44 },
        { clave: "inicial", titulo: "Saldo inicial" },
        { clave: "apertura", titulo: "Apertura" },
        { clave: "entradas", titulo: "Entradas" },
        { clave: "salidas", titulo: "Salidas" },
        { clave: "ajustes", titulo: "Correcciones" },
        { clave: "final", titulo: "Saldo final" },
      ],
      filas: [...saldos.values()],
    },
    {
      titulo: "Movimientos simulados",
      subtitulo,
      columnas: [
        { clave: "numero", titulo: "N°" },
        { clave: "fecha", titulo: "Fecha" },
        { clave: "producto", titulo: "Presentación", ancho: 40 },
        { clave: "movimiento", titulo: "Movimiento" },
        { clave: "cantidad", titulo: "Cantidad (presentaciones)" },
        { clave: "saldo", titulo: "Saldo" },
        { clave: "lote", titulo: "Lote" },
        { clave: "referencia", titulo: "Guía o respaldo", ancho: 28 },
        { clave: "folio", titulo: "Folio receta cheque" },
        { clave: "venta", titulo: "Venta" },
        { clave: "revision", titulo: "Revisión" },
      ],
      filas,
    },
  ];
}
