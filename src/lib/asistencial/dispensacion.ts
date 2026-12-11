import "server-only";
import { Prisma } from "@/generated/asistencial/client";
import { registrarEvento } from "@/lib/auditoria/eventos";
import { prismaAsistencial as db } from "@/lib/db/prisma-asistencial";
import { registrarRecepcionFrio } from "@/lib/inventario/cadena-de-frio";
import {
  diaDb,
  fechaVencimientoAsistencial,
  vencioEnAsistencial,
} from "@/lib/private/stock-dates";
import {
  type DispensacionInput,
  problemaRecetaAsistencial,
  type RemesaInput,
} from "@/lib/validation/dispensacion";
import { hoyChile } from "@/lib/validation/recetas";
import { revisionesParaSalida } from "./controlados";
import { registrarMovimientoAsistencial } from "./movimientos";

type Tx = Prisma.TransactionClient;
export class DispensacionError extends Error {}

/** Instante UTC en que empieza un día "YYYY-MM-DD" en Chile. */
function inicioDiaChile(dia: string) {
  const base = new Date(`${dia}T00:00:00Z`);
  const m = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Santiago",
    timeZoneName: "longOffset",
  })
    .formatToParts(base)
    .find((p) => p.type === "timeZoneName")
    ?.value.match(/GMT([+-])(\d{2}):(\d{2})/);
  if (!m) return base;
  const min = (Number(m[2]) * 60 + Number(m[3])) * (m[1] === "-" ? -1 : 1);
  return new Date(base.getTime() - min * 60_000);
}
const inicioMesChile = (hoy: string) => inicioDiaChile(`${hoy.slice(0, 8)}01`);
export async function stockDisponible(
  tx: Tx,
  medicamentoIds: number[],
  hoy: string,
) {
  const filas = await tx.stock.findMany({
    where: {
      lote: {
        medicamentoId: { in: medicamentoIds },
        medicamento: { activo: true },
        retiro: null,
        fechaVencimiento: { gte: diaDb(hoy) },
      },
      cantidad: { gt: 0 },
    },
    include: { lote: true },
  });
  return filas
    .map((s) => ({
      ...s,
      disponible: s.cantidad - s.cantidadBloqueada,
      vence: fechaVencimientoAsistencial(s.lote.fechaVencimiento),
    }))
    .filter((s) => s.disponible > 0)
    .sort((a, b) => a.vence.localeCompare(b.vence) || a.id - b.id);
}

/** Unidades ya entregadas este mes por paciente y medicamento. */
async function usadoEnMes(tx: Tx, pacienteId: number, hoy: string) {
  const filas = await tx.dispensacionDetalle.groupBy({
    by: ["medicamentoId"],
    where: {
      dispensacion: { pacienteId, creadaEn: { gte: inicioMesChile(hoy) } },
    },
    _sum: { cantidad: true, cantidadCorregida: true },
  });
  return new Map(
    filas.map((f) => [
      f.medicamentoId,
      (f._sum.cantidad ?? 0) - (f._sum.cantidadCorregida ?? 0),
    ]),
  );
}

const detallePendiente = {
  id: true,
  programaId: true,
  programa: { select: { nombre: true } },
  fechaReceta: true,
  folioReceta: true,
  medicoRut: true,
  medicoNombre: true,
  paciente: { select: { rut: true, nombre: true } },
  solicitudes: {
    where: { pendiente: { gt: 0 } },
    select: {
      medicamentoId: true,
      pendiente: true,
      prescrita: true,
      indicacion: true,
      medicamento: { select: { nombre: true, concentracion: true } },
    },
  },
} satisfies Prisma.DispensacionSelect;

export function listarPendientes(pacienteId?: number, antes?: number) {
  return db.dispensacion.findMany({
    where: {
      pacienteId,
      recetaId: null,
      id: antes === undefined ? undefined : { lt: antes },
      solicitudes: { some: { pendiente: { gt: 0 } } },
    },
    select: detallePendiente,
    orderBy: { id: "desc" },
    take: 31,
  });
}

export async function fichaDesdePendiente(id: number) {
  const origen = await db.dispensacion.findFirst({
    where: {
      id,
      recetaId: null,
      solicitudes: { some: { pendiente: { gt: 0 } } },
    },
    select: { paciente: { select: { rut: true } } },
  });
  return origen ? fichaPaciente(origen.paciente.rut, undefined, id) : null;
}

export async function inscripcionVigente(
  tx: Tx,
  pacienteId: number,
  programaId: number,
  hoy: string,
) {
  const inscripcion = await tx.inscripcionPrograma.findUnique({
    where: { pacienteId_programaId: { pacienteId, programaId } },
    include: {
      programa: {
        include: {
          medicamentos: {
            include: { medicamento: { select: { activo: true } } },
          },
        },
      },
    },
  });
  if (
    !inscripcion?.activo ||
    !inscripcion.programa.activo ||
    fechaVencimientoAsistencial(inscripcion.desde) > hoy ||
    (inscripcion.hasta && fechaVencimientoAsistencial(inscripcion.hasta) < hoy)
  )
    throw new DispensacionError(
      "El paciente no tiene una inscripción vigente en ese programa.",
    );
  return inscripcion;
}

/** Ficha del paciente para la pantalla de dispensación. */
export async function fichaPaciente(
  rut: string,
  antes?: number,
  pendienteId?: number,
) {
  const porPagina = 10;
  const paciente = await db.paciente.findUnique({
    where: { rut },
    include: {
      inscripciones: {
        include: {
          programa: {
            include: {
              medicamentos: {
                include: {
                  medicamento: {
                    select: {
                      id: true,
                      nombre: true,
                      concentracion: true,
                      formaFarmaceutica: true,
                    },
                  },
                },
              },
            },
          },
        },
      },
      dispensaciones: {
        where: antes ? { id: { lt: antes } } : undefined,
        orderBy: { id: "desc" },
        take: porPagina + 1,
        include: {
          programa: { select: { nombre: true } },
          solicitudes: {
            include: { medicamento: { select: { nombre: true } } },
          },
          detalles: {
            include: {
              medicamento: { select: { nombre: true } },
              lote: { select: { numeroLote: true, fechaVencimiento: true } },
            },
          },
        },
      },
    },
  });
  if (!paciente) return null;
  const hoy = hoyChile();
  const usado = await usadoEnMes(db, paciente.id, hoy);
  const ids = paciente.inscripciones.flatMap((i) =>
    i.programa.medicamentos.map((m) => m.medicamentoId),
  );
  const [stock, pendientes] = await Promise.all([
    stockDisponible(db, ids, hoy),
    pendienteId === undefined
      ? listarPendientes(paciente.id)
      : db.dispensacion.findMany({
          where: { pacienteId: paciente.id, id: pendienteId, recetaId: null },
          select: detallePendiente,
        }),
  ]);
  const porMedicamento = new Map<number, typeof stock>();
  for (const existencia of stock) {
    const id = existencia.lote.medicamentoId;
    const lotes = porMedicamento.get(id) ?? [];
    lotes.push(existencia);
    porMedicamento.set(id, lotes);
  }
  const fecha = new Intl.DateTimeFormat("es-CL", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "America/Santiago",
  });
  return {
    id: paciente.id,
    rut: paciente.rut,
    nombre: paciente.nombre,
    prevision: paciente.prevision,
    tramoFonasa: paciente.tramoFonasa,
    pendientes: pendientes
      .filter((p) => p.solicitudes.length > 0)
      .map((p) => ({
        id: p.id,
        programaId: p.programaId,
        programa: p.programa.nombre,
        receta: {
          folio: p.folioReceta ?? "",
          medicoRut: p.medicoRut,
          medicoNombre: p.medicoNombre,
          fecha: p.fechaReceta.toISOString().slice(0, 10),
        },
        items: p.solicitudes.map((s) => ({
          medicamentoId: s.medicamentoId,
          cantidad: s.pendiente,
          prescrita: s.prescrita,
          indicacion: s.indicacion,
          nombre: [s.medicamento.nombre, s.medicamento.concentracion]
            .filter(Boolean)
            .join(" · "),
        })),
      })),
    programas: paciente.inscripciones.map((i) => {
      const vigente =
        i.activo &&
        i.programa.activo &&
        i.desde.toISOString().slice(0, 10) <= hoy &&
        (!i.hasta || i.hasta.toISOString().slice(0, 10) >= hoy);
      return {
        id: i.programa.id,
        codigo: i.programa.codigo,
        nombre: i.programa.nombre,
        tipo: i.programa.tipo,
        vigente,
        medicamentos: i.programa.medicamentos.map((m) => {
          const existencias = porMedicamento.get(m.medicamentoId) ?? [];
          const lotes = [
            ...new Map(
              existencias.map((s) => [
                s.loteId,
                { id: s.loteId, numero: s.lote.numeroLote, vence: s.vence },
              ]),
            ).values(),
          ];
          return {
            id: m.medicamentoId,
            nombre: [
              m.medicamento.nombre,
              m.medicamento.concentracion,
              m.medicamento.formaFarmaceutica,
            ]
              .filter(Boolean)
              .join(" · "),
            cuotaMensual: m.cuotaMensual,
            usadoMes: usado.get(m.medicamentoId) ?? 0,
            stock: existencias.reduce((n, s) => n + s.disponible, 0),
            lotes,
          };
        }),
      };
    }),
    historialAntes:
      paciente.dispensaciones.length > porPagina
        ? paciente.dispensaciones[porPagina - 1].id
        : null,
    historial: paciente.dispensaciones.slice(0, porPagina).map((d) => ({
      id: d.id,
      pendienteId: d.pendienteId,
      sinEntrega: !d.detalles.length,
      quedaronPendientes: d.solicitudes.length
        ? d.solicitudes.reduce((total, item) => total + item.solicitada, 0) -
          d.detalles.reduce((total, item) => total + item.cantidad, 0)
        : 0,
      fecha: fecha.format(d.creadaEn),
      programa: d.programa.nombre,
      entregada: d.detalles.length > 0,
      receta: {
        id: d.recetaId,
        folio: d.folioReceta,
        fecha: fechaVencimientoAsistencial(d.fechaReceta),
        prescriptor: `${d.medicoNombre} (${d.medicoRut})`,
      },
      solicitudes: d.solicitudes.map((s) => ({
        id: s.medicamentoId,
        nombre: s.medicamento.nombre,
        prescrita: s.prescrita,
        indicacion: s.indicacion,
        solicitada: s.solicitada,
        pendiente: s.pendiente,
        saldo: s.saldoComprobante,
        disponible: s.disponible,
        motivo: s.motivo,
        proximoPaso: s.proximoPaso,
      })),
      retira:
        d.detalles.length && d.retiraNombre
          ? `${d.retiraNombre} (${d.retiraParentesco})`
          : d.detalles.length
            ? "Titular"
            : "—",
      detalle: d.detalles
        .map(
          (x) =>
            `${x.cantidad} × ${x.medicamento.nombre} · lote ${x.lote.numeroLote} · vence ${fechaVencimientoAsistencial(x.lote.fechaVencimiento)}${x.cantidadCorregida ? ` · ${x.cantidadCorregida} corregidas` : ""}`,
        )
        .join(", "),
    })),
  };
}
export type FichaPaciente = NonNullable<
  Awaited<ReturnType<typeof fichaPaciente>>
>;

async function dispensacionConfirmada(
  tx: Tx,
  input: DispensacionInput,
  usuarioId: number,
) {
  const entrega = await tx.dispensacion.findUnique({
    where: { claveOperacion: input.claveOperacion },
    select: {
      id: true,
      usuarioId: true,
      recetaId: true,
      paciente: { select: { rut: true } },
      programaId: true,
      fechaReceta: true,
      folioReceta: true,
      medicoRut: true,
      medicoNombre: true,
      retiraRut: true,
      retiraNombre: true,
      retiraParentesco: true,
      observaciones: true,
      pendienteId: true,
      solicitudes: {
        select: {
          medicamentoId: true,
          solicitada: true,
          prescrita: true,
          indicacion: true,
        },
      },
      detalles: { select: { medicamentoId: true, cantidad: true } },
    },
  });
  if (!entrega) return null;

  const cantidades = new Map<number, number>();
  for (const { medicamentoId, cantidad } of entrega.detalles)
    cantidades.set(
      medicamentoId,
      (cantidades.get(medicamentoId) ?? 0) + cantidad,
    );
  const solicitadas = new Map(
    entrega.solicitudes.map((s) => [s.medicamentoId, s]),
  );
  if (
    entrega.pendienteId !== (input.pendienteId ?? null) ||
    entrega.usuarioId !== usuarioId ||
    entrega.recetaId !== null ||
    entrega.paciente.rut !== input.pacienteRut ||
    entrega.programaId !== input.programaId ||
    entrega.fechaReceta.getTime() !== diaDb(input.receta.fecha).getTime() ||
    (entrega.folioReceta ?? "") !== input.receta.folio ||
    entrega.medicoRut !== input.receta.medicoRut ||
    entrega.medicoNombre !== input.receta.medicoNombre ||
    entrega.retiraRut !== (input.retira?.rut ?? null) ||
    entrega.retiraNombre !== (input.retira?.nombre ?? null) ||
    entrega.retiraParentesco !== (input.retira?.parentesco ?? null) ||
    (entrega.observaciones ?? "") !== input.observaciones ||
    (solicitadas.size || cantidades.size) !== input.items.length ||
    !input.items.every(
      ({ medicamentoId, cantidad, entregar, prescrita, indicacion }) => {
        const linea = solicitadas.get(medicamentoId);
        return (
          (linea?.solicitada ?? cantidades.get(medicamentoId)) === cantidad &&
          (cantidades.get(medicamentoId) ?? 0) === (entregar ?? cantidad) &&
          (input.pendienteId
            ? prescrita === undefined && !indicacion
            : (linea?.prescrita ?? undefined) === prescrita &&
              (linea?.indicacion ?? "") === (indicacion ?? ""))
        );
      },
    )
  )
    throw new DispensacionError(
      "La clave ya corresponde a otra entrega. Consulta el historial antes de registrar una nueva.",
    );
  return resumenEntrega(entrega.id, input);
}

function resumenEntrega(id: number, input: DispensacionInput) {
  const solicitadas = input.items.reduce(
    (total, item) => total + item.cantidad,
    0,
  );
  const entregadas = input.items.reduce(
    (total, item) => total + (item.entregar ?? item.cantidad),
    0,
  );
  return { id, entregadas, pendientes: solicitadas - entregadas };
}

export const recuperarEntregaHistorica = (
  input: DispensacionInput,
  usuarioId: number,
) => dispensacionConfirmada(db, input, usuarioId);

/** Registra una entrega sin costo con asignación FEFO, en una transacción. */
export async function dispensar(
  input: DispensacionInput,
  usuarioId: number,
  contingencia?: {
    tx: Tx;
    lotes: { stockId: number; cantidad: number }[];
  },
) {
  if (
    new Set(input.items.map((i) => i.medicamentoId)).size !== input.items.length
  )
    throw new DispensacionError("Hay medicamentos repetidos.");

  if (contingencia)
    return registrarDispensacion(input, usuarioId, contingencia);
  try {
    return await registrarDispensacion(input, usuarioId);
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      (error.code === "P2034" || error.code === "P2002")
    ) {
      const confirmada = await dispensacionConfirmada(db, input, usuarioId);
      if (confirmada) return confirmada;
    }
    throw error;
  }
}

export function registrarDispensacion(
  input: DispensacionInput,
  usuarioId: number,
  opciones?: {
    tx: Tx;
    lotes?: { stockId: number; cantidad: number }[];
    receta?: {
      id: number;
      controlada: boolean;
      huella: string;
      solicitudes: Prisma.DispensacionSolicitudUncheckedCreateWithoutDispensacionInput[];
      stock: Awaited<ReturnType<typeof stockDisponible>>;
    };
  },
) {
  const confirmar = async (tx: Tx) => {
    const hoy = hoyChile();
    if (!opciones?.receta) {
      const confirmada = await dispensacionConfirmada(tx, input, usuarioId);
      if (confirmada) return confirmada;
      const problema = problemaRecetaAsistencial(input.receta.fecha, hoy);
      if (problema) throw new DispensacionError(problema);
    }
    if (input.retira && input.retira.rut === input.pacienteRut)
      throw new DispensacionError(
        "Si retira el titular, deja vacíos los datos de quien retira.",
      );
    const paciente = await tx.paciente.findUnique({
      where: { rut: input.pacienteRut },
    });
    if (!paciente)
      throw new DispensacionError("El paciente no está registrado.");
    if (
      !opciones?.receta &&
      input.receta.folio &&
      (await tx.recetaAsistencial.findUnique({
        where: {
          pacienteId_folio: {
            pacienteId: paciente.id,
            folio: input.receta.folio.toUpperCase(),
          },
        },
        select: { id: true },
      }))
    )
      throw new DispensacionError(
        "La receta ya tiene saldo en Dispensación. Concilia la entrega de esa receta.",
      );
    const inscripcion = await inscripcionVigente(
      tx,
      paciente.id,
      input.programaId,
      hoy,
    );

    const contingencia = opciones?.lotes !== undefined;
    const faltantes = input.items.some(
      ({ cantidad, entregar }) => (entregar ?? cantidad) < cantidad,
    );
    if (
      (contingencia && input.pendienteId) ||
      (faltantes && (contingencia || input.pendienteId))
    )
      throw new DispensacionError(
        "Esta operación no admite generar otro pendiente.",
      );

    const alcance = {
      pacienteId: paciente.id,
      programaId: input.programaId,
      folioReceta: input.receta.folio || null,
      medicoRut: input.receta.medicoRut,
      fechaReceta: diaDb(input.receta.fecha),
    };
    if (input.pendienteId) {
      if (
        input.items.some(
          ({ prescrita, indicacion }) => prescrita !== undefined || indicacion,
        )
      )
        throw new DispensacionError(
          "Al retomar un pendiente se conservan los datos de la receta original.",
        );
      const origen = await tx.dispensacion.findFirst({
        where: {
          ...alcance,
          id: input.pendienteId,
          recetaId: null,
          medicoNombre: input.receta.medicoNombre,
        },
        select: {
          solicitudes: { select: { medicamentoId: true, pendiente: true } },
        },
      });
      if (
        !origen ||
        input.items.some(
          ({ medicamentoId, cantidad }) =>
            cantidad >
            (origen.solicitudes.find((s) => s.medicamentoId === medicamentoId)
              ?.pendiente ?? 0),
        )
      )
        throw new DispensacionError(
          "El saldo cambió o no corresponde a la receta. Actualiza la ficha.",
        );
    } else if (!contingencia && !opciones?.receta) {
      const abierto = await tx.dispensacion.findFirst({
        where: {
          ...alcance,
          solicitudes: {
            some: {
              medicamentoId: {
                in: input.items.map(({ medicamentoId }) => medicamentoId),
              },
              pendiente: { gt: 0 },
            },
          },
        },
        select: { id: true },
      });
      if (abierto)
        throw new DispensacionError(
          `Ya existe un pendiente #${abierto.id} para esta receta. Retómalo desde Pendientes de entrega.`,
        );
    }

    const usado = await usadoEnMes(tx, paciente.id, hoy);
    for (const item of input.items) {
      const cubierto = inscripcion.programa.medicamentos.find(
        (m) => m.medicamentoId === item.medicamentoId,
      );
      if (!cubierto)
        throw new DispensacionError(
          `El medicamento #${item.medicamentoId} no pertenece al programa.`,
        );
      if (!cubierto.medicamento.activo)
        throw new DispensacionError(
          `El medicamento #${item.medicamentoId} está inactivo.`,
        );
      const restante =
        cubierto.cuotaMensual - (usado.get(item.medicamentoId) ?? 0);
      if (item.cantidad > restante)
        throw new DispensacionError(
          `Supera la cuota mensual: quedan ${Math.max(0, restante)} unidades de ese medicamento este mes.`,
        );
    }

    const revisiones = await revisionesParaSalida(
      tx,
      input.items.filter((i) => i.cantidad > 0).map((i) => i.medicamentoId),
      opciones?.receta
        ? {
            recetaId: opciones.receta.id,
            controlada: opciones.receta.controlada,
          }
        : undefined,
    );

    const stock =
      opciones?.receta?.stock ??
      (await stockDisponible(
        tx,
        input.items.map((i) => i.medicamentoId),
        hoy,
      ));
    const detalles: {
      medicamentoId: number;
      loteId: number;
      ubicacionId: number;
      cantidad: number;
      stockId: number;
      cantidadBloqueada: number;
      fechaVencimiento: Date;
    }[] = [];
    for (const item of input.items) {
      const lotes = stock.filter(
        (s) => s.lote.medicamentoId === item.medicamentoId,
      );
      const entregar = item.entregar ?? item.cantidad;
      if (
        !opciones?.receta &&
        entregar < item.cantidad &&
        entregar !==
          Math.min(
            item.cantidad,
            lotes.reduce((total, lote) => total + lote.disponible, 0),
          )
      )
        throw new DispensacionError(
          "Cambió el stock disponible. Actualiza la ficha y vuelve a confirmar las cantidades.",
        );
      let falta = entregar;
      for (const s of lotes) {
        if (!falta) break;
        const toma = Math.min(falta, s.disponible);
        detalles.push({
          medicamentoId: item.medicamentoId,
          loteId: s.loteId,
          ubicacionId: s.ubicacionId,
          cantidad: toma,
          stockId: s.id,
          cantidadBloqueada: s.cantidadBloqueada,
          fechaVencimiento: s.lote.fechaVencimiento,
        });
        falta -= toma;
      }
      if (falta)
        throw new DispensacionError(
          `Stock insuficiente: faltan ${falta} unidades del medicamento #${item.medicamentoId}.`,
        );
    }

    const lotesContingencia = opciones?.lotes;
    if (
      lotesContingencia &&
      (lotesContingencia.length !== detalles.length ||
        detalles.some(
          (d) =>
            !lotesContingencia.some(
              (l) => l.stockId === d.stockId && l.cantidad === d.cantidad,
            ),
        ))
    )
      throw new DispensacionError(
        "Los lotes del registro no coinciden con la asignación FEFO. Revisa inventario antes de conciliar.",
      );

    for (const d of detalles) {
      if (vencioEnAsistencial(d.fechaVencimiento))
        throw new DispensacionError(
          "Un lote venció antes de confirmar. Actualiza la ficha e intenta nuevamente.",
        );
      const r = await tx.stock.updateMany({
        where: {
          id: d.stockId,
          loteId: d.loteId,
          ubicacionId: d.ubicacionId,
          cantidadBloqueada: d.cantidadBloqueada,
          cantidad: { gte: d.cantidad + d.cantidadBloqueada },
          lote: {
            medicamentoId: d.medicamentoId,
            medicamento: { activo: true },
            retiro: null,
            fechaVencimiento: d.fechaVencimiento,
          },
        },
        data: { cantidad: { decrement: d.cantidad } },
      });
      if (r.count !== 1)
        throw new DispensacionError(
          "El stock cambió antes de confirmar. Actualiza la ficha e intenta nuevamente.",
        );
    }
    const solicitudes = input.items.map(
      ({ medicamentoId, cantidad, entregar, prescrita, indicacion }) => ({
        medicamentoId,
        solicitada: cantidad,
        pendiente: cantidad - (entregar ?? cantidad),
        prescrita: prescrita ?? null,
        indicacion: indicacion || null,
        saldoComprobante: cantidad - (entregar ?? cantidad),
      }),
    );
    if (input.pendienteId) {
      for (const solicitud of solicitudes) {
        const { medicamentoId, solicitada: cantidad } = solicitud;
        const [actualizada] =
          await tx.dispensacionSolicitud.updateManyAndReturn({
            where: {
              dispensacionId: input.pendienteId,
              medicamentoId,
              pendiente: { gte: cantidad },
            },
            data: { pendiente: { decrement: cantidad } },
            select: { prescrita: true, indicacion: true, pendiente: true },
          });
        if (!actualizada)
          throw new DispensacionError(
            "El saldo del pendiente cambió. Actualiza la ficha.",
          );
        solicitud.prescrita = actualizada.prescrita;
        solicitud.indicacion = actualizada.indicacion;
        solicitud.saldoComprobante = actualizada.pendiente;
      }
    }
    const dispensacion = await tx.dispensacion.create({
      select: {
        id: true,
        detalles: {
          select: { id: true, cantidad: true, loteId: true, ubicacionId: true },
        },
      },
      data: {
        claveOperacion: input.claveOperacion,
        pacienteId: paciente.id,
        programaId: input.programaId,
        folioReceta: input.receta.folio || null,
        medicoRut: input.receta.medicoRut,
        medicoNombre: input.receta.medicoNombre,
        fechaReceta: diaDb(input.receta.fecha),
        retiraRut: input.retira?.rut ?? null,
        retiraNombre: input.retira?.nombre ?? null,
        retiraParentesco: input.retira?.parentesco ?? null,
        observaciones: input.observaciones || null,
        usuarioId,
        pendienteId: input.pendienteId,
        recetaId: opciones?.receta?.id,
        huellaSolicitud: opciones?.receta?.huella,
        solicitudes: { create: opciones?.receta?.solicitudes ?? solicitudes },
        detalles: {
          create: detalles.map((d) => ({
            medicamentoId: d.medicamentoId,
            loteId: d.loteId,
            ubicacionId: d.ubicacionId,
            cantidad: d.cantidad,
            revisionControlId: revisiones.get(d.medicamentoId),
          })),
        },
      },
    });
    for (const d of dispensacion.detalles)
      await registrarMovimientoAsistencial(tx, {
        tipo: "SALIDA",
        origen: opciones?.lotes ? "CONTINGENCIA" : "DISPENSACION",
        usuarioId,
        ubicacionId: d.ubicacionId,
        dispensacionDetalleId: d.id,
        cantidad: d.cantidad,
        loteId: d.loteId,
        motivo: `Dispensación #${dispensacion.id} · ${inscripcion.programa.nombre}`,
      });
    await registrarEvento(tx, "asistencial", usuarioId, {
      accion: "DECIDIR",
      entidad: "DISPENSACION",
      entidadId: dispensacion.id,
      motivo: input.pendienteId
        ? "ENTREGA_PENDIENTE"
        : faltantes
          ? detalles.length
            ? "ENTREGA_PARCIAL"
            : "SIN_STOCK"
          : "ENTREGA",
      datos: input.pendienteId ? { registroId: input.pendienteId } : undefined,
    });
    return resumenEntrega(dispensacion.id, input);
  };
  return opciones
    ? confirmar(opciones.tx)
    : db.$transaction(confirmar, {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      });
}

/** Recepción de una remesa: crea o completa lotes y suma stock. */
export async function recibirRemesa(input: RemesaInput, usuarioId: number) {
  return db.$transaction(
    async (tx) => {
      if (
        await tx.remesa.findUnique({
          where: {
            proveedor_guia: { proveedor: input.proveedor, guia: input.guia },
          },
        })
      )
        throw new DispensacionError(
          `La guía ${input.guia} de ${input.proveedor} ya fue recibida.`,
        );
      const remesa = await tx.remesa.create({
        data: {
          guia: input.guia,
          proveedor: input.proveedor,
          observaciones: input.observaciones || null,
          usuarioId,
        },
      });
      let enCuarentena = 0;
      for (const item of input.items) {
        const vencimiento = diaDb(item.fechaVencimiento);
        if (vencioEnAsistencial(vencimiento))
          throw new DispensacionError(
            `El lote ${item.numeroLote} ya está vencido; no se recibe.`,
          );
        const lote = await tx.lote.upsert({
          where: {
            medicamentoId_numeroLote: {
              medicamentoId: item.medicamentoId,
              numeroLote: item.numeroLote,
            },
          },
          create: {
            medicamentoId: item.medicamentoId,
            numeroLote: item.numeroLote,
            fechaVencimiento: vencimiento,
          },
          update: {},
          include: { retiro: { select: { id: true } } },
        });
        if (
          fechaVencimientoAsistencial(lote.fechaVencimiento) !==
          item.fechaVencimiento
        )
          throw new DispensacionError(
            `El lote ${item.numeroLote} ya existe con otro vencimiento.`,
          );
        if (lote.retiro)
          throw new DispensacionError(
            `El lote ${item.numeroLote} está retirado del mercado.`,
          );
        const producto = await tx.medicamento.findUnique({
          where: { id: item.medicamentoId },
          select: { activo: true, frioMinimo: true, frioMaximo: true },
        });
        if (!producto?.activo)
          throw new DispensacionError("Selecciona un medicamento activo.");
        const stock = await tx.stock.upsert({
          where: {
            loteId_ubicacionId: {
              loteId: lote.id,
              ubicacionId: item.ubicacionId,
            },
          },
          create: {
            loteId: lote.id,
            ubicacionId: item.ubicacionId,
            cantidad: item.cantidad,
          },
          update: { cantidad: { increment: item.cantidad } },
        });
        if (
          await registrarRecepcionFrio(
            tx,
            stock,
            producto,
            item.cantidad,
            usuarioId,
            item.lecturaFrio,
          )
        )
          enCuarentena += item.cantidad;
        const detalle = await tx.remesaDetalle.create({
          data: {
            remesaId: remesa.id,
            loteId: lote.id,
            ubicacionId: item.ubicacionId,
            cantidad: item.cantidad,
          },
        });
        await registrarMovimientoAsistencial(tx, {
          tipo: "ENTRADA",
          origen: "REMESA",
          usuarioId,
          remesaDetalleId: detalle.id,
          ubicacionId: item.ubicacionId,
          cantidad: item.cantidad,
          loteId: lote.id,
          motivo: `Remesa ${input.proveedor} guía ${input.guia}`,
        });
      }
      return { ...remesa, enCuarentena };
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
  );
}
