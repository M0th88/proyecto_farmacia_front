import "server-only";
import type { z } from "zod";
import { Prisma } from "@/generated/privada/client";
import { registrarEvento } from "@/lib/auditoria/eventos";
import { prismaPrivada } from "@/lib/db/prisma-privada";
import {
  clasesFiscalizadas,
  type clasificacionControlSchema,
  esFiscalizado,
  type movimientoLibroSchema,
} from "@/lib/types/controlados";

type Tx = Prisma.TransactionClient;

export class LibroError extends Error {}

export function verificarClasificacion(producto: {
  nombre: string;
  condicionVenta: string;
  controlLegal: string;
}) {
  if (
    (producto.condicionVenta === "RECETA_CHEQUE" &&
      !esFiscalizado(producto.controlLegal)) ||
    (producto.condicionVenta === "RECETA_RETENIDA" &&
      producto.controlLegal === "PENDIENTE")
  )
    throw new LibroError(
      `${producto.nombre}: revisa su clasificación en Libro de Controlados.`,
    );
  if (
    esFiscalizado(producto.controlLegal) &&
    !["RECETA_RETENIDA", "RECETA_CHEQUE"].includes(producto.condicionVenta)
  )
    throw new LibroError(
      `${producto.nombre}: revisa la condición de venta en el catálogo.`,
    );
}

function stockEnLibro(medicamentoId: number, sucursalId: number) {
  return { lote: { medicamentoId }, ubicacion: { sucursalId } };
}

async function stockReal(tx: Tx, medicamentoId: number, sucursalId: number) {
  const r = await tx.stock.aggregate({
    where: stockEnLibro(medicamentoId, sucursalId),
    _sum: { cantidad: true },
  });
  return r._sum.cantidad ?? 0;
}

async function ultimoSaldo(tx: Tx, medicamentoId: number, sucursalId: number) {
  const ultimo = await tx.registroControlado.findFirst({
    where: { medicamentoId, sucursalId },
    orderBy: { id: "desc" },
    select: { saldo: true },
  });
  return ultimo?.saldo ?? null;
}

function validarSaldo(saldo: number | null, diferencia: number) {
  if (saldo === null)
    throw new LibroError(
      "Abre el libro de esta presentación en la sucursal antes de mover su stock.",
    );
  if (saldo + diferencia < 0 || saldo + diferencia > 2_147_483_647)
    throw new LibroError(
      "El saldo resultante del libro no es válido. Concilia las existencias.",
    );
  return saldo + diferencia;
}

/** Registra el movimiento de inventario y su asiento en la transacción del llamador. */
export async function registrarMovimientoStock(
  tx: Tx,
  data: Prisma.MovimientoStockUncheckedCreateInput,
  evidencia: {
    recetaId?: number | null;
    referencia?: string;
    tipoBaja?: "DESTRUCCION" | "ROBO" | "PERDIDA";
    claveOperacion?: string;
    huellaOperacion?: string;
    soloInventario?: boolean;
  } = {},
) {
  const movimiento = await tx.movimientoStock.create({ data });
  if (!data.cantidad || evidencia.soloInventario) return;
  const { medicamento } = await tx.lote.findUniqueOrThrow({
    where: { id: data.loteId },
    select: {
      medicamento: {
        select: {
          id: true,
          nombre: true,
          controlLegal: true,
          condicionVenta: true,
        },
      },
    },
  });
  verificarClasificacion(medicamento);
  if (!esFiscalizado(medicamento.controlLegal)) return;
  const ubicacion = data.ubicacionId
    ? await tx.ubicacionInventario.findUnique({
        where: { id: data.ubicacionId },
        select: { sucursalId: true },
      })
    : null;
  const sucursalId = ubicacion?.sucursalId;
  if (!sucursalId)
    throw new LibroError(
      "El stock controlado necesita una ubicación con sucursal.",
    );
  if (data.tipo === "ENTRADA" && !evidencia.referencia)
    throw new LibroError(
      "Ingresa la guía de recepción para este medicamento controlado.",
    );
  if (data.ventaId && !evidencia.recetaId)
    throw new LibroError(
      "La salida por venta de un controlado requiere su receta.",
    );
  const diferencia = data.tipo === "SALIDA" ? -data.cantidad : data.cantidad;
  const tipo =
    evidencia.tipoBaja ??
    (data.tipo === "TRASPASO"
      ? diferencia > 0
        ? "ENTRADA"
        : "SALIDA"
      : data.tipo);
  const saldo = validarSaldo(
    await ultimoSaldo(tx, medicamento.id, sucursalId),
    diferencia,
  );
  return tx.registroControlado.create({
    data: {
      medicamentoId: medicamento.id,
      sucursalId,
      clase: medicamento.controlLegal,
      movimientoStockId: movimiento.id,
      loteId: data.loteId,
      ventaId: data.ventaId,
      recetaId: evidencia.recetaId,
      usuarioId: data.usuarioId,
      referencia: evidencia.referencia,
      tipo,
      cantidad: tipo === "AJUSTE" ? diferencia : Math.abs(diferencia),
      saldo,
      detalle: data.motivo ?? "Movimiento de inventario",
      claveOperacion: evidencia.claveOperacion,
      huellaOperacion: evidencia.huellaOperacion,
    },
  });
}

export function clasificarControl(
  input: z.infer<typeof clasificacionControlSchema>,
  usuarioId: number,
) {
  return prismaPrivada.$transaction(
    async (tx) => {
      const producto = await tx.medicamento.findUnique({
        where: { id: input.medicamentoId },
        select: { controlLegal: true, condicionVenta: true, nombre: true },
      });
      if (!producto) throw new LibroError("La presentación no existe.");
      if (input.clase !== "PENDIENTE")
        verificarClasificacion({ ...producto, controlLegal: input.clase });
      if (
        producto.controlLegal !== input.clase &&
        (await tx.registroControlado.findFirst({
          where: {
            medicamentoId: input.medicamentoId,
            sucursalId: { not: null },
          },
          select: { id: true },
        }))
      )
        throw new LibroError(
          "La presentación ya tiene un libro abierto. Conserva su clasificación y revisa el historial.",
        );
      await tx.medicamento.update({
        where: { id: input.medicamentoId },
        data: {
          controlLegal: input.clase,
          controlFuente: input.fuente,
          controlRevisadoPor: usuarioId,
          controlRevisadoEn: new Date(),
        },
      });
      await registrarEvento(tx, "privada", usuarioId, {
        accion: "DECIDIR",
        entidad: "LIBRO_CONTROLADOS",
        entidadId: input.medicamentoId,
        motivo: "CLASIFICACION",
        datos: { clasificacion: input.clase },
      });
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
  );
}

export function registrarMovimientoLibro(
  input: z.infer<typeof movimientoLibroSchema>,
  usuarioId: number,
) {
  return prismaPrivada.$transaction(
    async (tx) => {
      const {
        medicamentoId,
        sucursalId,
        tipo,
        cantidad,
        detalle,
        claveOperacion,
      } = input;
      const huellaOperacion = JSON.stringify(input);
      const anterior = await tx.registroControlado.findUnique({
        where: { claveOperacion },
      });
      if (anterior) {
        if (
          anterior.usuarioId !== usuarioId ||
          anterior.huellaOperacion !== huellaOperacion
        )
          throw new LibroError(
            "La clave de operación ya se usó con otros datos.",
          );
        return anterior;
      }
      const med = await tx.medicamento.findUnique({
        where: { id: medicamentoId },
        select: { controlLegal: true },
      });
      if (!med || !esFiscalizado(med.controlLegal))
        throw new LibroError(
          "Selecciona una presentación con control legal confirmado.",
        );
      const previo = await ultimoSaldo(tx, medicamentoId, sucursalId);
      if (tipo === "APERTURA" || tipo === "AJUSTE") {
        const fisico = await stockReal(tx, medicamentoId, sucursalId);
        if (tipo === "APERTURA" && previo !== null)
          throw new LibroError("El libro ya está abierto en esta sucursal.");
        const saldo =
          tipo === "APERTURA" ? cantidad : validarSaldo(previo, cantidad);
        if (saldo !== fisico)
          throw new LibroError(
            "El saldo debe coincidir con las existencias de la sucursal. Verifica el conteo y actualiza.",
          );
        const registro = await tx.registroControlado.create({
          data: {
            medicamentoId,
            sucursalId,
            tipo,
            cantidad,
            saldo,
            detalle,
            usuarioId,
            clase: med.controlLegal,
            claveOperacion,
            huellaOperacion,
          },
        });
        await registrarEvento(tx, "privada", usuarioId, {
          accion: "DECIDIR",
          entidad: "LIBRO_CONTROLADOS",
          entidadId: registro.id,
          sucursalId,
          motivo: tipo === "APERTURA" ? "APERTURA" : "CONCILIACION",
        });
        return registro;
      }
      const stock = await tx.stock.findFirst({
        where: {
          id: input.stockId,
          ...stockEnLibro(medicamentoId, sucursalId),
        },
        select: {
          id: true,
          loteId: true,
          ubicacionId: true,
          cantidad: true,
          cantidadBloqueada: true,
        },
      });
      if (!stock || stock.cantidad - stock.cantidadBloqueada < cantidad)
        throw new LibroError(
          "No hay unidades suficientes fuera de cuarentena en ese lote.",
        );
      const restante = stock.cantidad - cantidad;
      const cambio = await tx.stock.updateMany({
        where: {
          id: stock.id,
          cantidad: stock.cantidad,
          cantidadBloqueada: stock.cantidadBloqueada,
        },
        data: {
          cantidad: restante,
          cantidadBloqueada: Math.min(stock.cantidadBloqueada, restante),
        },
      });
      if (!cambio.count)
        throw new LibroError("El stock cambió. Actualiza los datos.");
      const registro = await registrarMovimientoStock(
        tx,
        {
          tipo: "SALIDA",
          loteId: stock.loteId,
          ubicacionId: stock.ubicacionId,
          cantidad,
          usuarioId,
          motivo: detalle,
          origen: tipo,
        },
        {
          tipoBaja: tipo,
          referencia: input.referencia,
          claveOperacion,
          huellaOperacion,
        },
      );
      if (!registro) throw new LibroError("No se pudo registrar la baja.");
      await registrarEvento(tx, "privada", usuarioId, {
        accion: "DECIDIR",
        entidad: "LIBRO_CONTROLADOS",
        entidadId: registro.id,
        sucursalId,
        motivo: "BAJA",
      });
      return registro;
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
  );
}

export async function firmarRegistros(
  ids: number[],
  usuarioId: number,
  sucursalId: number | null,
) {
  return prismaPrivada.$transaction(async (tx) => {
    const registros = await tx.registroControlado.updateManyAndReturn({
      where: { id: { in: ids }, sucursalId, firmadoEn: null },
      data: { firmadoPor: usuarioId, firmadoEn: new Date() },
      select: { id: true },
    });
    if (registros.length)
      await registrarEvento(tx, "privada", usuarioId, {
        accion: "FIRMAR",
        entidad: "LIBRO_CONTROLADOS",
        sucursalId,
        motivo: "FIRMA",
        datos: {
          cantidad: registros.length,
          registros: registros.map((r) => r.id),
        },
      });
    return registros.length;
  });
}

export async function catalogoControlados() {
  return prismaPrivada.medicamento.findMany({
    where: {
      activo: true,
      OR: [
        { condicionVenta: { in: ["RECETA_RETENIDA", "RECETA_CHEQUE"] } },
        { controlLegal: { not: "PENDIENTE" } },
      ],
    },
    orderBy: { nombre: "asc" },
    select: {
      id: true,
      nombre: true,
      concentracion: true,
      formaFarmaceutica: true,
      condicionVenta: true,
      controlLegal: true,
      controlFuente: true,
      controlRevisadoPor: true,
      controlRevisadoEn: true,
    },
  });
}

export async function resumenLibro(sucursalId: number) {
  const meds = await prismaPrivada.medicamento.findMany({
    where: { controlLegal: { in: [...clasesFiscalizadas] } },
    orderBy: { nombre: "asc" },
    select: {
      id: true,
      nombre: true,
      concentracion: true,
      formaFarmaceutica: true,
      controlLegal: true,
      lotes: {
        select: {
          numeroLote: true,
          stocks: {
            where: { ubicacion: { sucursalId }, cantidad: { gt: 0 } },
            select: {
              id: true,
              cantidad: true,
              ubicacion: { select: { nombre: true } },
            },
          },
        },
      },
      registrosControlados: {
        where: { sucursalId },
        orderBy: { id: "desc" },
        take: 1,
        select: { saldo: true },
      },
      _count: {
        select: {
          registrosControlados: { where: { sucursalId, firmadoEn: null } },
        },
      },
    },
  });
  return meds.map((m) => {
    const existencias = m.lotes.flatMap((lote) =>
      lote.stocks.map((s) => ({
        id: s.id,
        cantidad: s.cantidad,
        lote: lote.numeroLote,
        ubicacion: s.ubicacion.nombre,
      })),
    );
    const stock = existencias.reduce((n, s) => n + s.cantidad, 0);
    const saldo = m.registrosControlados[0]?.saldo ?? null;
    return {
      medicamentoId: m.id,
      nombre: [m.nombre, m.concentracion, m.formaFarmaceutica]
        .filter(Boolean)
        .join(" · "),
      clase: m.controlLegal,
      saldoLibro: saldo,
      stockReal: stock,
      diferencia: saldo === null ? null : stock - saldo,
      pendientesFirma: m._count.registrosControlados,
      existencias,
    };
  });
}
export type ResumenControlado = Awaited<
  ReturnType<typeof resumenLibro>
>[number];

const fechaHora = new Intl.DateTimeFormat("es-CL", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "America/Santiago",
});

export async function registrosLibro(opciones: {
  sucursalId: number | null;
  medicamentoId?: number;
  soloPendientes?: boolean;
  periodo?: { gte: Date; lt: Date };
  take?: number;
}) {
  const registros = await prismaPrivada.registroControlado.findMany({
    where: {
      sucursalId: opciones.sucursalId,
      creadoEn: opciones.periodo
        ? { gte: opciones.periodo.gte, lt: opciones.periodo.lt }
        : undefined,
      medicamentoId: opciones.medicamentoId,
      firmadoEn: opciones.soloPendientes ? null : undefined,
    },
    orderBy: { id: "desc" },
    take: opciones.take ?? 200,
    include: {
      medicamento: { select: { nombre: true } },
      receta: {
        select: {
          tipo: true,
          folio: true,
          pacienteRut: true,
          medicoNombre: true,
        },
      },
      movimientoStock: { select: { lote: { select: { numeroLote: true } } } },
    },
  });
  const usuarios = await prismaPrivada.usuario.findMany({
    where: {
      id: {
        in: [
          ...new Set(
            registros.flatMap((r) =>
              [r.usuarioId, r.firmadoPor].filter((x): x is number => !!x),
            ),
          ),
        ],
      },
    },
    select: { id: true, nombre: true, apellido: true },
  });
  const nombre = new Map(
    usuarios.map((u) => [
      u.id,
      [u.nombre, u.apellido].filter(Boolean).join(" "),
    ]),
  );
  return registros.map((r) => ({
    id: r.id,
    // Se formatea en el servidor para evitar diferencias de ICU al hidratar.
    fecha: fechaHora.format(r.creadoEn),
    medicamento: r.medicamento.nombre,
    tipo: r.tipo,
    cantidad: r.cantidad,
    saldo: r.saldo,
    detalle: r.detalle,
    referencia: r.referencia,
    lote: r.movimientoStock?.lote.numeroLote ?? null,
    ventaId: r.ventaId,
    receta: r.receta,
    registradoPor: r.usuarioId ? (nombre.get(r.usuarioId) ?? null) : null,
    firmadoPor: r.firmadoPor ? (nombre.get(r.firmadoPor) ?? null) : null,
    firmadoEn: r.firmadoEn ? fechaHora.format(r.firmadoEn) : null,
  }));
}
export type RegistroLibro = Awaited<ReturnType<typeof registrosLibro>>[number];
