import "server-only";
import type { Prisma } from "@/generated/asistencial/client";
import type { Prisma as PrismaPrivada } from "@/generated/privada/client";
import { registrarMovimientoAsistencial } from "@/lib/asistencial/movimientos";
import { registrarEvento } from "@/lib/auditoria/eventos";
import type { Pharmacy } from "@/lib/auth/pharmacies";
import type { PharmacyDb } from "@/lib/db/pharmacy-db";
import { requireBranch } from "@/lib/private/branch-access";
import { registrarMovimientoStock } from "@/lib/private/controlados";
import {
  diaDb,
  stockDate,
  vencioEnAsistencial,
} from "@/lib/private/stock-dates";
import {
  type ComandoFrio,
  fueraDeRango,
  type LecturaFrioInput,
  type RangoFrio,
  rangoDelProducto,
} from "@/lib/types/cadena-de-frio";
import { esFiscalizado } from "@/lib/types/controlados";

export class CadenaFrioError extends Error {}

type Tx = Prisma.TransactionClient;
type StockBloqueable = {
  id: number;
  cantidad: number;
  cantidadBloqueada: number;
};
const serializable = { isolationLevel: "Serializable" } as const;
const sinResolver = { origen: "EQUIPO", resueltoEn: null } as const;

export async function comprobarUbicacionFrio(
  tx: Tx,
  ubicacionId: number,
  scope?: number,
) {
  if (scope === undefined) return;
  const ubicacion = await (
    tx as unknown as PrismaPrivada.TransactionClient
  ).ubicacionInventario.findUnique({
    where: { id: ubicacionId },
    select: { sucursalId: true },
  });
  requireBranch(scope, ubicacion?.sucursalId);
}

function fechaObservada(input: LecturaFrioInput) {
  const observadaEn = new Date(input.observadaEn);
  if (observadaEn > new Date())
    throw new CadenaFrioError(
      "La fecha de la lectura no puede estar en el futuro.",
    );
  return observadaEn;
}

async function exigirEquipo(tx: Tx, ubicacionId: number, rango: RangoFrio) {
  const equipo = await tx.equipoFrio.findUnique({
    where: { ubicacionId },
    include: {
      incidentes: { where: sinResolver, take: 1 },
      lecturas: {
        where: { origen: "EQUIPO" },
        orderBy: { observadaEn: "desc" },
        take: 1,
        select: { fueraDeRango: true },
      },
    },
  });
  if (!equipo || fueraDeRango(equipo, rango))
    throw new CadenaFrioError(
      "Selecciona una ubicación con un equipo compatible con el rango del fármaco.",
    );
  if (equipo.incidentes.length)
    throw new CadenaFrioError(
      "El equipo tiene una excursión abierta. Usa otro equipo compatible.",
    );
  if (equipo.lecturas[0]?.fueraDeRango)
    throw new CadenaFrioError(
      "El equipo requiere una nueva lectura dentro de rango antes de recibir existencias.",
    );
  return equipo;
}

async function inmovilizar(
  tx: Tx,
  stock: StockBloqueable,
  cantidad: number,
  incidente: { id: number; motivo: string },
  usuarioId: number,
) {
  if (!cantidad) return;
  const resultado = await tx.stock.updateMany({
    where: {
      id: stock.id,
      cantidad: { gte: stock.cantidadBloqueada + cantidad },
      cantidadBloqueada: stock.cantidadBloqueada,
    },
    data: { cantidadBloqueada: { increment: cantidad } },
  });
  if (!resultado.count)
    throw new CadenaFrioError(
      "Cambió el stock de la ubicación. Actualiza e intenta nuevamente.",
    );
  await tx.casoCuarentena.create({
    data: {
      stockId: stock.id,
      incidenteFrioId: incidente.id,
      cantidad,
      tipo: "TRANSITORIA",
      motivo: incidente.motivo,
      registradoPor: usuarioId,
    },
  });
}

async function registrarEvidencia(
  tx: Tx,
  input: LecturaFrioInput,
  rango: RangoFrio,
  contexto: {
    equipoId: number;
    origen: "EQUIPO" | "RECEPCION" | "TRASPASO";
    registradaPor: number;
    stockId?: number;
    incidenteId?: number;
    clave?: string;
  },
) {
  const { minima, maxima, referencia } = input;
  return tx.lecturaFrio.create({
    data: {
      ...contexto,
      minima,
      maxima,
      referencia,
      observadaEn: fechaObservada(input),
      limiteMinimo: rango.minima,
      limiteMaximo: rango.maxima,
      fueraDeRango: fueraDeRango(input, rango),
    },
  });
}

export async function registrarRecepcionFrio(
  transaccion: Tx | PrismaPrivada.TransactionClient,
  stock: StockBloqueable & { ubicacionId: number },
  producto: { frioMinimo: number | null; frioMaximo: number | null },
  cantidad: number,
  usuarioId: number,
  lectura?: LecturaFrioInput,
  origen: "RECEPCION" | "TRASPASO" = "RECEPCION",
) {
  const rango = rangoDelProducto(producto);
  if (!rango) return false;
  const tx = transaccion as unknown as Tx;
  const equipo = await exigirEquipo(tx, stock.ubicacionId, rango);
  const motivo = !lectura
    ? "Recepción refrigerada sin respaldo de temperatura."
    : fueraDeRango(lectura, rango)
      ? "Temperatura de recepción fuera del rango del fármaco."
      : undefined;
  if (origen === "TRASPASO" && motivo)
    throw new CadenaFrioError(
      "Registra una lectura en rango para el traspaso refrigerado.",
    );
  const incidente = motivo
    ? await tx.incidenteFrio.create({
        data: {
          equipoId: equipo.id,
          origen: "RECEPCION",
          motivo,
          creadoPor: usuarioId,
        },
      })
    : undefined;
  if (lectura)
    await registrarEvidencia(tx, lectura, rango, {
      equipoId: equipo.id,
      origen,
      registradaPor: usuarioId,
      stockId: stock.id,
      incidenteId: incidente?.id,
    });
  if (incidente) await inmovilizar(tx, stock, cantidad, incidente, usuarioId);
  return !!incidente;
}

async function guardarProducto(
  tx: Tx,
  input: Extract<ComandoFrio, { accion: "PRODUCTO" }>,
  usuarioId: number,
) {
  const producto = await tx.medicamento.findUnique({
    where: { id: input.medicamentoId },
    select: { activo: true, frioMinimo: true, frioMaximo: true },
  });
  if (!producto?.activo)
    throw new CadenaFrioError("Selecciona un fármaco activo.");
  const anterior = rangoDelProducto(producto);
  if (
    !anterior ||
    anterior.minima !== input.minima ||
    anterior.maxima !== input.maxima
  ) {
    const stocks = await tx.stock.findMany({
      where: {
        cantidad: { gt: 0 },
        lote: { medicamentoId: input.medicamentoId },
      },
    });
    if (anterior && stocks.length)
      throw new CadenaFrioError(
        "Para cambiar un rango ya configurado, deja primero la presentación sin existencias.",
      );
    for (const stock of stocks) {
      const equipo = await exigirEquipo(tx, stock.ubicacionId, input);
      const cantidad = stock.cantidad - stock.cantidadBloqueada;
      if (stock.cantidadBloqueada)
        throw new CadenaFrioError(
          "Resuelve las cuarentenas existentes antes de configurar este fármaco.",
        );
      const incidente = await tx.incidenteFrio.create({
        data: {
          equipoId: equipo.id,
          origen: "RECEPCION",
          motivo:
            "Revisión inicial de existencias al configurar cadena de frío.",
          creadoPor: usuarioId,
        },
      });
      await inmovilizar(tx, stock, cantidad, incidente, usuarioId);
    }
  }
  return tx.medicamento.update({
    where: { id: input.medicamentoId },
    data: {
      frioMinimo: input.minima,
      frioMaximo: input.maxima,
      frioReferencia: input.referencia,
      frioConfiguradoEn: new Date(),
      frioConfiguradoPor: usuarioId,
    },
    select: { id: true },
  });
}

async function guardarLectura(
  tx: Tx,
  input: Extract<ComandoFrio, { accion: "LECTURA" }>,
  usuarioId: number,
  scope?: number,
) {
  const equipo = await tx.equipoFrio.findUnique({
    where: { id: input.equipoId },
  });
  if (!equipo) throw new CadenaFrioError("El equipo no existe.");
  await comprobarUbicacionFrio(tx, equipo.ubicacionId, scope);
  const observadaEn = fechaObservada(input.lectura);
  const repetida = await tx.lecturaFrio.findUnique({
    where: { clave: input.clave },
  });
  if (repetida) {
    if (
      repetida.registradaPor !== usuarioId ||
      repetida.equipoId !== equipo.id ||
      repetida.observadaEn.getTime() !== observadaEn.getTime() ||
      repetida.minima !== input.lectura.minima ||
      repetida.maxima !== input.lectura.maxima ||
      repetida.referencia !== input.lectura.referencia
    )
      throw new CadenaFrioError(
        "La clave de lectura ya se usó con otros datos.",
      );
    return { id: repetida.id, incidenteId: repetida.incidenteId };
  }
  const anterior = await tx.lecturaFrio.findFirst({
    where: { equipoId: equipo.id, origen: "EQUIPO" },
    orderBy: { observadaEn: "desc" },
  });
  if (anterior && anterior.observadaEn >= observadaEn)
    throw new CadenaFrioError(
      "Ingresa una fecha y hora posterior a la última lectura del equipo.",
    );
  let incidente = await tx.incidenteFrio.findFirst({
    where: { equipoId: equipo.id, ...sinResolver },
  });
  if (fueraDeRango(input.lectura, equipo) && !incidente) {
    incidente = await tx.incidenteFrio.create({
      data: {
        equipoId: equipo.id,
        origen: "EQUIPO",
        motivo: "Excursión de temperatura del equipo.",
        creadoPor: usuarioId,
      },
    });
    const stocks = await tx.stock.findMany({
      where: {
        ubicacionId: equipo.ubicacionId,
        cantidad: { gt: 0 },
        lote: { medicamento: { frioMinimo: { not: null } } },
      },
    });
    for (const stock of stocks)
      await inmovilizar(
        tx,
        stock,
        stock.cantidad - stock.cantidadBloqueada,
        incidente,
        usuarioId,
      );
  }
  const lectura = await registrarEvidencia(tx, input.lectura, equipo, {
    equipoId: equipo.id,
    incidenteId: incidente?.id,
    origen: "EQUIPO",
    registradaPor: usuarioId,
    clave: input.clave,
  });
  return { id: lectura.id, incidenteId: lectura.incidenteId };
}

async function resolver(
  tx: Tx,
  input: Extract<ComandoFrio, { accion: "DECISION" }>,
  usuarioId: number,
  farmacia: Pharmacy,
  puedeControlar: boolean,
  scope?: number,
) {
  const incidente = await tx.incidenteFrio.findUnique({
    where: { id: input.incidenteId },
    include: {
      equipo: true,
      cuarentenas: {
        where: { resueltoEn: null },
        include: { stock: { include: { lote: true } } },
      },
    },
  });
  if (!incidente) throw new CadenaFrioError("El incidente no existe.");
  await comprobarUbicacionFrio(tx, incidente.equipo.ubicacionId, scope);
  const repetida = await tx.decisionFrio.findUnique({
    where: { clave: input.clave },
  });
  if (repetida) {
    if (
      repetida.usuarioId !== usuarioId ||
      repetida.incidenteId !== incidente.id ||
      repetida.decision !== input.decision ||
      repetida.motivo !== input.motivo ||
      repetida.respaldo !== input.respaldo
    )
      throw new CadenaFrioError(
        "La clave de decisión ya se usó con otros datos.",
      );
    return { id: repetida.id };
  }
  if (incidente.resueltoEn)
    throw new CadenaFrioError("El incidente ya está resuelto.");
  if (input.decision === "LIBERAR") {
    const excursionAbierta = await tx.incidenteFrio.findFirst({
      where: { equipoId: incidente.equipoId, ...sinResolver },
    });
    if (excursionAbierta && excursionAbierta.id !== incidente.id)
      throw new CadenaFrioError(
        "Primero resuelve la excursión abierta del equipo.",
      );
    const ultima = await tx.lecturaFrio.findFirst({
      where: { equipoId: incidente.equipoId, origen: "EQUIPO" },
      orderBy: { observadaEn: "desc" },
      select: { fueraDeRango: true, incidenteId: true },
    });
    if (
      !ultima ||
      ultima.fueraDeRango ||
      (incidente.origen === "EQUIPO" && ultima.incidenteId !== incidente.id)
    )
      throw new CadenaFrioError(
        "Registra una lectura del equipo dentro de rango antes de liberar.",
      );
  }
  if (input.decision === "BAJA" && incidente.origen === "EQUIPO") {
    const otras = await tx.casoCuarentena.findFirst({
      where: {
        OR: [
          { incidenteFrioId: null },
          { incidenteFrioId: { not: incidente.id } },
        ],
        resueltoEn: null,
        stock: {
          ubicacionId: incidente.equipo.ubicacionId,
          lote: { medicamento: { frioMinimo: { not: null } } },
        },
      },
      select: { id: true },
    });
    if (otras)
      throw new CadenaFrioError(
        "Resuelve primero la baja de las otras cuarentenas activas de este equipo.",
      );
  }
  const decision = await tx.decisionFrio.create({
    data: {
      incidenteId: incidente.id,
      decision: input.decision,
      motivo: input.motivo,
      respaldo: input.respaldo,
      usuarioId,
      clave: input.clave,
    },
  });
  const sucursalId =
    farmacia === "privada"
      ? (
          await (
            tx as unknown as PrismaPrivada.TransactionClient
          ).ubicacionInventario.findUnique({
            where: { id: incidente.equipo.ubicacionId },
            select: { sucursalId: true },
          })
        )?.sucursalId
      : undefined;
  await registrarEvento(tx, farmacia, usuarioId, {
    accion: "DECIDIR",
    entidad: "CADENA_FRIO",
    entidadId: incidente.id,
    sucursalId,
    motivo: input.decision === "LIBERAR" ? "LIBERACION" : input.decision,
    datos: { registroId: decision.id },
  });
  if (input.decision === "MANTENER") return { id: decision.id };
  const baja = input.decision === "BAJA";
  const ahora = new Date();
  const cerrado = await tx.incidenteFrio.updateMany({
    where: { id: incidente.id, resueltoEn: null },
    data: { resueltoEn: ahora },
  });
  if (!cerrado.count)
    throw new CadenaFrioError("Otro usuario resolvió el incidente.");
  for (const caso of incidente.cuarentenas) {
    const vence = caso.stock.lote.fechaVencimiento;
    if (farmacia === "asistencial") {
      if (
        !baja &&
        (await tx.retiroAsistencial.findUnique({
          where: { loteId: caso.stock.loteId },
        }))
      )
        throw new CadenaFrioError(
          "El lote tiene una alerta de retiro vigente.",
        );
      if (baja && !puedeControlar) {
        const med = await tx.medicamento.findUnique({
          where: { id: caso.stock.lote.medicamentoId },
          select: { controlLegal: true },
        });
        if (med && esFiscalizado(med.controlLegal))
          throw new CadenaFrioError(
            "La baja requiere autorización de controlados.",
          );
      }
    }
    if (
      !baja &&
      (farmacia === "asistencial"
        ? vencioEnAsistencial(vence, stockDate(ahora))
        : vence <= ahora)
    )
      throw new CadenaFrioError(
        "El incidente incluye lotes vencidos. Registra su baja.",
      );
    const actual = await tx.stock.updateMany({
      where: {
        id: caso.stockId,
        cantidadBloqueada: { gte: caso.cantidad },
        cantidad: { gte: caso.cantidad },
        ...(!baja &&
          farmacia === "asistencial" && {
            lote: {
              fechaVencimiento: { gte: diaDb(stockDate(new Date())) },
              retiro: null,
            },
          }),
      },
      data: {
        cantidadBloqueada: { decrement: caso.cantidad },
        ...(baja && { cantidad: { decrement: caso.cantidad } }),
      },
    });
    if (!actual.count)
      throw new CadenaFrioError(
        "Cambió el saldo en cuarentena. Actualiza e intenta nuevamente.",
      );
    await tx.casoCuarentena.update({
      where: { id: caso.id },
      data: {
        resolucion: baja ? "RECHAZADO" : "LIBERADO",
        motivoResolucion: input.motivo,
        resueltoPor: usuarioId,
        resueltoEn: ahora,
      },
    });
    const movimiento = {
      tipo: baja ? "SALIDA" : "AJUSTE",
      loteId: caso.stock.loteId,
      cantidad: baja ? caso.cantidad : 0,
      motivo: `Incidente de frío #${incidente.id} · ${input.motivo}`,
    } as const;
    if (farmacia === "privada")
      await registrarMovimientoStock(
        tx as unknown as PrismaPrivada.TransactionClient,
        {
          ...movimiento,
          ubicacionId: caso.stock.ubicacionId,
          usuarioId,
          origen: baja ? "BAJA_CADENA_FRIO" : "LIBERACION_CADENA_FRIO",
        },
        { referencia: input.respaldo },
      );
    else
      await registrarMovimientoAsistencial(tx, {
        ...movimiento,
        usuarioId,
        ubicacionId: caso.stock.ubicacionId,
        origen: "CADENA_FRIO",
      });
  }
  return { id: decision.id };
}

export function ejecutarCadenaFrio(
  db: PharmacyDb,
  farmacia: Pharmacy,
  scope: number | undefined,
  usuarioId: number,
  input: ComandoFrio,
  puedeControlar = false,
) {
  return db.$transaction(async (tx) => {
    if (input.accion === "EQUIPO") {
      let ubicacionId = input.ubicacionId;
      if (ubicacionId) {
        await comprobarUbicacionFrio(tx, ubicacionId, scope);
        if (
          farmacia === "privada" &&
          scope === undefined &&
          !(
            await (
              tx as unknown as PrismaPrivada.TransactionClient
            ).ubicacionInventario.findUnique({
              where: { id: ubicacionId },
              select: { sucursalId: true },
            })
          )?.sucursalId
        )
          throw new CadenaFrioError(
            "Asigna la ubicación a una sucursal antes de registrar el equipo.",
          );
      } else {
        if (farmacia !== "asistencial" || !input.nuevaUbicacion)
          throw new CadenaFrioError(
            "Crea primero la ubicación en Sucursales y Ubicaciones.",
          );
        const ubicacion = await tx.ubicacionInventario.create({
          data: { nombre: input.nuevaUbicacion, tipo: "BODEGA" },
          select: { id: true },
        });
        ubicacionId = ubicacion.id;
      }
      return tx.equipoFrio.create({
        data: {
          nombre: input.nombre,
          minima: input.minima,
          maxima: input.maxima,
          ubicacionId,
          creadoPor: usuarioId,
        },
        select: { id: true },
      });
    }
    if (input.accion === "PRODUCTO")
      return guardarProducto(tx, input, usuarioId);
    if (input.accion === "LECTURA")
      return guardarLectura(tx, input, usuarioId, scope);
    return resolver(tx, input, usuarioId, farmacia, puedeControlar, scope);
  }, serializable);
}
