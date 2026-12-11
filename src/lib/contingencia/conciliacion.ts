import "server-only";
import type { Prisma } from "@/generated/asistencial/client";
import type { Prisma as Privada } from "@/generated/privada/client";
import { revisionesParaSalida } from "@/lib/asistencial/controlados";
import { DispensacionError, dispensar } from "@/lib/asistencial/dispensacion";
import { ErrorTrazabilidad } from "@/lib/asistencial/operaciones-inventario";
import { registrarEvento } from "@/lib/auditoria/eventos";
import type { Pharmacy } from "@/lib/auth/pharmacies";
import type { getPharmacyUser } from "@/lib/auth/session";
import { pharmacyDb } from "@/lib/db/pharmacy-db";
import {
  BranchAccessError,
  branchScope,
  requireBranch,
} from "@/lib/private/branch-access";
import { LibroError } from "@/lib/private/controlados";
import { confirmSale } from "@/lib/private/fefo-sales";
import { roleHasPermission } from "@/lib/private/permissions";
import { RecetaError } from "@/lib/private/recetas";
import type { ResultadoContingencia } from "@/lib/types/contingencia";
import { hoyChile } from "@/lib/validation/recetas";
import { ErrorContingencia, type OperacionContingencia } from "./planilla";

type User = NonNullable<Awaited<ReturnType<typeof getPharmacyUser>>>;
type Tx = Prisma.TransactionClient;

export function puedeConciliar(user: User) {
  return (
    roleHasPermission(user.rol, "contingencia") &&
    roleHasPermission(user.rol, "pos")
  );
}

async function buscarLotes(
  tx: Tx,
  farmacia: Pharmacy,
  op: OperacionContingencia,
) {
  const lotes = [];
  for (const linea of op.lotes) {
    const base = {
      ubicacionId: linea.ubicacionId,
      lote: {
        numeroLote: linea.numeroLote,
        medicamentoId: linea.medicamentoId,
      },
    };
    const stock =
      farmacia === "privada"
        ? await (tx as unknown as Privada.TransactionClient).stock.findFirst({
            where: { ...base, ubicacion: { sucursalId: op.sucursalId } },
            select: { id: true, cantidad: true, cantidadBloqueada: true },
          })
        : await tx.stock.findFirst({
            where: { ...base, lote: { ...base.lote, retiro: null } },
            select: { id: true, cantidad: true, cantidadBloqueada: true },
          });
    if (!stock || stock.cantidad - stock.cantidadBloqueada < linea.cantidad)
      throw new ErrorContingencia(
        `Falta stock disponible para el medicamento #${linea.medicamentoId} en el lote indicado. Revisa si está retirado o en cuarentena.`,
      );
    lotes.push({
      medicamentoId: linea.medicamentoId,
      stockId: stock.id,
      cantidad: linea.cantidad,
    });
  }
  return lotes;
}

const selectDetalle = {
  medicamentoId: true,
  ubicacionId: true,
  cantidad: true,
  lote: { select: { numeroLote: true } },
} as const;

async function verificarExistente(
  tx: Tx,
  farmacia: Pharmacy,
  op: OperacionContingencia,
  id: number,
) {
  const where = { id };
  const previa =
    farmacia === "privada"
      ? await (tx as unknown as Privada.TransactionClient).venta.findFirst({
          where: {
            ...where,
            sucursalId: op.sucursalId ?? 0,
            tipoOperacion: "VENTA",
            estado: "CONFIRMADA",
          },
          select: {
            total: true,
            metodoPago: true,
            creadaEn: true,
            detalles: { select: selectDetalle },
          },
        })
      : await tx.dispensacion.findFirst({
          where: {
            ...where,
            programaId: op.entrega?.programaId,
            paciente: { rut: op.entrega?.pacienteRut },
          },
          select: { creadaEn: true, detalles: { select: selectDetalle } },
        });
  if (
    !previa ||
    previa.detalles.length !== op.lotes.length ||
    hoyChile(previa.creadaEn) !== hoyChile(op.ocurridaEn) ||
    ("total" in previa &&
      (!previa.total.eq(op.venta?.totalEsperado ?? -1) ||
        previa.metodoPago !== op.venta?.metodoPago)) ||
    op.lotes.some(
      (l) =>
        !previa.detalles.some(
          (d) =>
            d.medicamentoId === l.medicamentoId &&
            d.ubicacionId === l.ubicacionId &&
            d.cantidad === l.cantidad &&
            d.lote.numeroLote === l.numeroLote,
        ),
    )
  ) {
    throw new ErrorContingencia(
      "La operación existente no coincide con el registro de contingencia.",
    );
  }
  if (
    await tx.registroContingencia.findUnique({
      where: { operacionId: id },
      select: { id: true },
    })
  )
    throw new ErrorContingencia(
      "La operación existente ya se concilió con otro folio.",
    );
  return id;
}

export async function conciliar(
  farmacia: Pharmacy,
  user: User,
  op: OperacionContingencia,
  aplicar: boolean,
  db = pharmacyDb(farmacia),
): Promise<ResultadoContingencia> {
  if (!puedeConciliar(user))
    throw new BranchAccessError(
      "Tu rol no puede conciliar operaciones de contingencia.",
    );
  const resultado = (
    estado: ResultadoContingencia["estado"],
    mensaje: string,
    operacionId?: number,
  ) => ({
    clave: op.clave,
    folio: op.folio,
    sucursalId: op.sucursalId,
    estado,
    mensaje,
    operacionId,
  });
  try {
    if (farmacia === "privada") requireBranch(branchScope(user), op.sucursalId);
    return await db.$transaction(
      async (tx) => {
        const anterior = await tx.registroContingencia.findUnique({
          where: { clave: op.clave },
        });
        if (anterior) {
          if (anterior.huella !== op.huella)
            throw new ErrorContingencia(
              "Este folio ya existe con datos distintos. Revisa el comprobante anterior.",
            );
          return resultado(
            "REGISTRADA",
            "El folio ya fue conciliado.",
            anterior.operacionId,
          );
        }
        const previa = op.operacionExistente
          ? await verificarExistente(tx, farmacia, op, op.operacionExistente)
          : null;
        if (
          !previa &&
          farmacia === "asistencial" &&
          hoyChile(op.ocurridaEn).slice(0, 7) !== hoyChile().slice(0, 7)
        )
          throw new ErrorContingencia(
            "La entrega corresponde a otro período de cuota. Requiere revisión del historial.",
          );
        const lotes = previa ? [] : await buscarLotes(tx, farmacia, op);
        if (!previa && farmacia === "asistencial")
          await revisionesParaSalida(
            tx,
            op.lotes.map((l) => l.medicamentoId),
          );
        if (!aplicar)
          return resultado(
            "POR_CONCILIAR",
            previa
              ? "Se vinculará la operación existente, sin mover stock."
              : "Stock identificado. Al confirmar se validarán las reglas y se registrará la operación.",
            previa ?? undefined,
          );
        const operacionId =
          previa ??
          (op.venta
            ? (
                await confirmSale(
                  { ...op.venta, lotes },
                  user,
                  tx as unknown as Privada.TransactionClient,
                )
              ).id
            : (await dispensar(op.entrega!, user.id, { tx, lotes })).id);
        const registro = await tx.registroContingencia.create({
          data: {
            clave: op.clave,
            folio: op.folio,
            sucursalId: op.sucursalId,
            ocurridaEn: op.ocurridaEn,
            huella: op.huella,
            operacionId,
            conciliadaPor: user.id,
          },
          select: { id: true },
        });
        await registrarEvento(tx, farmacia, user.id, {
          accion: "CREAR",
          entidad: "CONTINGENCIA",
          entidadId: registro.id,
          sucursalId: op.sucursalId,
          motivo: "CONCILIACION",
          datos: { registroId: operacionId },
        });
        return resultado(
          "CONCILIADA",
          previa
            ? "Vinculada a la operación existente."
            : "Operación confirmada.",
          operacionId,
        );
      },
      { isolationLevel: "Serializable" },
    );
  } catch (error) {
    if (
      error &&
      typeof error === "object" &&
      "code" in error &&
      ["P2002", "P2034"].includes(String(error.code))
    ) {
      const anterior = await db.registroContingencia.findUnique({
        where: { clave: op.clave },
      });
      if (anterior?.huella === op.huella)
        return resultado(
          "REGISTRADA",
          "El folio ya fue conciliado.",
          anterior.operacionId,
        );
      return resultado(
        "REVISAR",
        "El folio o las existencias cambiaron. Actualiza la vista previa antes de volver a confirmar.",
      );
    }
    if (
      error instanceof Error &&
      (error.constructor === Error ||
        error instanceof ErrorContingencia ||
        error instanceof DispensacionError ||
        error instanceof ErrorTrazabilidad ||
        error instanceof BranchAccessError ||
        error instanceof RecetaError ||
        error instanceof LibroError)
    )
      return resultado("REVISAR", error.message);
    return resultado(
      "REVISAR",
      "No se pudo conciliar el folio. Revisa la disponibilidad de la base.",
    );
  }
}
