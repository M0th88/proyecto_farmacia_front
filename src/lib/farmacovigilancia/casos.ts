import "server-only";
import type { z } from "zod";
import type { Prisma } from "@/generated/asistencial/client";
import type { Prisma as Privada } from "@/generated/privada/client";
import { registrarEvento } from "@/lib/auditoria/eventos";
import type { Pharmacy } from "@/lib/auth/pharmacies";
import type { getPharmacyUser } from "@/lib/auth/session";
import { pharmacyDb } from "@/lib/db/pharmacy-db";
import { branchScope, requireBranch } from "@/lib/private/branch-access";
import { roleHasPermission } from "@/lib/private/permissions";
import type { CambioRam, datosRam } from "@/lib/types/farmacovigilancia";

type User = NonNullable<Awaited<ReturnType<typeof getPharmacyUser>>>;
type Datos = z.output<typeof datosRam>;
type Caso = Prisma.CasoRamGetPayload<Record<string, never>>;

export class ErrorRam extends Error {
  readonly estado: number;

  constructor(message: string, estado = 409) {
    super(message);
    this.estado = estado;
  }
}

export function accesoRam(
  farmacia: Pharmacy,
  user: User,
): Prisma.CasoRamWhereInput {
  if (
    !roleHasPermission(user.rol, "farmacovigilancia") &&
    !roleHasPermission(user.rol, "ram_gestionar")
  )
    throw new ErrorRam("Tu rol no tiene acceso a Farmacovigilancia.", 403);
  const sucursalId = farmacia === "privada" ? branchScope(user) : undefined;
  requireBranch(sucursalId);
  return {
    sucursalId,
    creadoPor: roleHasPermission(user.rol, "ram_gestionar")
      ? undefined
      : user.id,
  };
}

async function datosDelCaso(
  tx: Prisma.TransactionClient,
  farmacia: Pharmacy,
  sucursalId: number | null,
  datos: Datos,
) {
  const medicamento = await tx.medicamento.findUnique({
    where: { id: datos.medicamentoId },
    select: { nombre: true },
  });
  if (!medicamento) throw new ErrorRam("Selecciona un medicamento registrado.");
  const conOperacion = datos.operacionId !== undefined;
  let lote: { id: number; numeroLote: string } | null = null;
  let detalleId: number | null = null;
  const select = { id: true, numeroLote: true } as const;
  if (conOperacion && farmacia === "privada") {
    const privada = tx as unknown as Privada.TransactionClient;
    const detalles = await privada.detalleVenta.findMany({
      where: {
        id: datos.detalleId,
        ventaId: datos.operacionId,
        medicamentoId: datos.medicamentoId,
        venta: { sucursalId },
        ...(datos.numeroLote && { lote: { numeroLote: datos.numeroLote } }),
      },
      select: { id: true, lote: { select } },
      take: 2,
    });
    if (!detalles.length)
      throw new ErrorRam(
        "El detalle no corresponde a la venta, el medicamento o la sucursal.",
      );
    if (detalles.length === 1) ({ lote, id: detalleId } = detalles[0]);
  } else if (conOperacion) {
    const detalles = await tx.dispensacionDetalle.findMany({
      where: {
        id: datos.detalleId,
        dispensacionId: datos.operacionId,
        medicamentoId: datos.medicamentoId,
        ...(datos.numeroLote && { lote: { numeroLote: datos.numeroLote } }),
      },
      select: { id: true, lote: { select } },
      take: 2,
    });
    if (!detalles.length)
      throw new ErrorRam(
        "El detalle no corresponde a la entrega o al medicamento.",
      );
    if (detalles.length === 1) ({ lote, id: detalleId } = detalles[0]);
  }
  if (lote && datos.numeroLote && datos.numeroLote !== lote.numeroLote)
    throw new ErrorRam(
      "El número de lote no coincide con el detalle indicado.",
    );
  if (!lote && datos.numeroLote)
    lote = await tx.lote.findFirst({
      where: {
        numeroLote: datos.numeroLote,
        medicamentoId: datos.medicamentoId,
      },
      select,
    });
  return {
    sucursalId,
    medicamentoId: datos.medicamentoId,
    medicamentoNombre: medicamento.nombre,
    loteId: lote?.id ?? null,
    numeroLote: lote?.numeroLote ?? (datos.numeroLote || null),
    operacionId: datos.operacionId ?? null,
    detalleId,
    pacienteRef: datos.pacienteRef,
    observadaEn: new Date(datos.observadaEn),
    conocidaEn: new Date(datos.conocidaEn),
    administradaEn: datos.administradaEn
      ? new Date(datos.administradaEn)
      : null,
    reaccion: datos.reaccion,
    seriedad: datos.seriedad,
    evolucion: datos.evolucion,
  };
}

export function registrarCaso(
  farmacia: Pharmacy,
  user: User,
  datos: Datos,
  db = pharmacyDb(farmacia),
) {
  accesoRam(farmacia, user);
  const sucursalId =
    farmacia === "privada" ? (datos.sucursalId ?? branchScope(user)) : null;
  if (farmacia === "privada") {
    if (!sucursalId) throw new ErrorRam("Selecciona una sucursal.", 400);
    requireBranch(branchScope(user), sucursalId);
  }
  return db.$transaction(async (tx) => {
    if (
      farmacia === "privada" &&
      !(await (tx as unknown as Privada.TransactionClient).sucursal.findUnique({
        where: { id: sucursalId ?? 0 },
        select: { id: true },
      }))
    )
      throw new ErrorRam("La sucursal no existe.", 400);
    const ficha = await datosDelCaso(tx, farmacia, sucursalId ?? null, datos);
    const caso = await tx.casoRam.create({
      data: {
        ...ficha,
        creadoPor: user.id,
        historial: { create: { accion: "REGISTRADA", actorId: user.id } },
      },
      select: { id: true, sucursalId: true },
    });
    await registrarEvento(tx, farmacia, user.id, {
      accion: "CREAR",
      entidad: "CASO_RAM",
      entidadId: caso.id,
      sucursalId: caso.sucursalId,
      motivo: "REVISION",
    });
    return caso;
  });
}

export function esReferente(caso: Pick<Caso, "referenteId">, user: User) {
  return (
    roleHasPermission(user.rol, "ram_gestionar") &&
    (user.rol.nombre === "Administrador" || caso.referenteId === user.id)
  );
}

export async function actualizarCaso(
  farmacia: Pharmacy,
  user: User,
  id: number,
  cambio: CambioRam,
  db = pharmacyDb(farmacia),
) {
  const alcance = accesoRam(farmacia, user);
  return db.$transaction(async (tx) => {
    const caso = await tx.casoRam.findFirst({ where: { id, ...alcance } });
    if (!caso)
      throw new ErrorRam("El caso no está disponible para tu cuenta.", 404);
    if (caso.version !== cambio.version)
      throw new ErrorRam("El caso cambió. Actualiza la página.");
    if (caso.estado === "CERRADA") throw new ErrorRam("El caso está cerrado.");
    const gestionar = roleHasPermission(user.rol, "ram_gestionar");
    const referente = esReferente(caso, user);
    const autor = caso.creadoPor === user.id;
    let datos: Prisma.CasoRamUncheckedUpdateInput = {};
    let detalle: string | undefined;
    switch (cambio.accion) {
      case "EDITAR":
        if (!referente && !(autor && caso.estado === "REGISTRADA"))
          throw new ErrorRam("Tu cuenta no puede editar este caso.", 403);
        if (caso.estado === "NOTIFICADA")
          throw new ErrorRam(
            "Registra las novedades como seguimiento del caso notificado.",
          );
        datos = await datosDelCaso(tx, farmacia, caso.sucursalId, cambio.datos);
        if (caso.estado === "LISTA") datos.estado = "EN_REVISION";
        break;
      case "ASIGNAR": {
        if (!gestionar)
          throw new ErrorRam("Tu rol no puede asignar referentes.", 403);
        const responsable = await tx.usuario.findFirst({
          where: { id: cambio.referenteId, activo: true },
          select: { rol: true, sucursalId: true },
        });
        if (
          !responsable ||
          !roleHasPermission(responsable.rol, "ram_gestionar") ||
          (farmacia === "privada" &&
            responsable.rol.nombre !== "Administrador" &&
            responsable.sucursalId !== caso.sucursalId)
        )
          throw new ErrorRam(
            "Selecciona un referente activo con acceso al establecimiento.",
          );
        datos = {
          referenteId: cambio.referenteId,
          ...(caso.estado !== "NOTIFICADA" && { estado: "EN_REVISION" }),
        };
        break;
      }
      case "SEGUIMIENTO":
        if (!autor && !referente)
          throw new ErrorRam(
            "Tu cuenta no puede agregar seguimiento a este caso.",
            403,
          );
        detalle = cambio.nota;
        break;
      case "LISTA":
        if (!referente)
          throw new ErrorRam(
            "Solo el referente puede completar la revisión.",
            403,
          );
        if (
          caso.estado !== "EN_REVISION" ||
          !caso.referenteId ||
          !caso.administradaEn ||
          !caso.evolucion ||
          caso.seriedad === "POR_EVALUAR"
        )
          throw new ErrorRam(
            "Completa la asignación, fecha de administración, seriedad y evolución antes de preparar la notificación.",
          );
        datos = { estado: "LISTA" };
        break;
      case "NOTIFICAR":
        if (!referente)
          throw new ErrorRam(
            "Solo el referente puede registrar la notificación.",
            403,
          );
        if (caso.estado !== "LISTA")
          throw new ErrorRam("Primero completa la revisión del caso.");
        if (!(cambio.folio || cambio.adjuntoId))
          throw new ErrorRam(
            "Registra el folio simulado o adjunta evidencia del ejercicio.",
          );
        if (
          cambio.adjuntoId &&
          !(await tx.adjuntoPrivado.findFirst({
            where: {
              id: cambio.adjuntoId,
              tipo: "CASO_RAM",
              entidadId: id,
              sucursalId: caso.sucursalId,
            },
            select: { id: true },
          }))
        )
          throw new ErrorRam("La evidencia debe ser un adjunto de este caso.");
        datos = {
          estado: "NOTIFICADA",
          evidenciaFolio: cambio.folio,
          evidenciaAdjuntoId: cambio.adjuntoId,
          notificadaEn: new Date(),
          notificadaPor: user.id,
        };
        break;
      case "CERRAR":
        if (!referente)
          throw new ErrorRam("Solo el referente puede cerrar este caso.", 403);
        if (caso.estado !== "NOTIFICADA")
          throw new ErrorRam(
            "Registra primero la evidencia de notificación simulada.",
          );
        datos = { estado: "CERRADA", cerradaEn: new Date() };
        detalle = cambio.nota;
        break;
    }
    const actualizado = await tx.casoRam.updateMany({
      where: { id, version: cambio.version },
      data: { ...datos, version: { increment: 1 } },
    });
    if (!actualizado.count)
      throw new ErrorRam("El caso cambió. Actualiza la página.");
    await tx.seguimientoRam.create({
      data: { casoId: id, actorId: user.id, accion: cambio.accion, detalle },
    });
    await registrarEvento(tx, farmacia, user.id, {
      accion: "ACTUALIZAR",
      entidad: "CASO_RAM",
      entidadId: id,
      sucursalId: caso.sucursalId,
      motivo:
        cambio.accion === "NOTIFICAR"
          ? "NOTIFICACION_SIMULADA"
          : cambio.accion === "CERRAR"
            ? "CIERRE"
            : "SEGUIMIENTO",
    });
    return { id };
  });
}
