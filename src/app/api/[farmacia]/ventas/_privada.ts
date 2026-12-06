import { z } from "zod";
import { Prisma } from "@/generated/privada/client";
import { registrarEvento } from "@/lib/auditoria/eventos";
import { prismaPrivada } from "@/lib/db/prisma-privada";
import { isTransactionConflict } from "@/lib/db/transaction-conflict";
import { canOperate } from "@/lib/fefo";
import { currentPrivateUser } from "@/lib/private/auth";
import {
  BranchAccessError,
  branchAssignmentMessage,
  branchScope,
  requireBranch,
} from "@/lib/private/branch-access";
import { confirmSale } from "@/lib/private/fefo-sales";
import { saleSchema } from "@/lib/types/fefo";

export async function GET() {
  const user = await currentPrivateUser();
  if (!user)
    return Response.json({ error: "Debes iniciar sesión." }, { status: 401 });
  try {
    const sucursalId = branchScope(user);
    requireBranch(sucursalId);
    const ventas = await prismaPrivada.venta.findMany({
      where: { sucursalId },
      take: 30,
      orderBy: { creadaEn: "desc" },
      include: {
        detalles: {
          include: {
            medicamento: { select: { nombre: true } },
            lote: { select: { numeroLote: true } },
          },
        },
      },
    });
    await registrarEvento(prismaPrivada, "privada", user.id, {
      accion: "CONSULTAR",
      entidad: "VENTA",
      sucursalId,
      motivo: "HISTORIAL",
      datos: { cantidad: ventas.length },
    });
    return Response.json(
      ventas.map((v) => ({
        id: v.id,
        creadaEn: v.creadaEn,
        estado: v.estado,
        tipoOperacion: v.tipoOperacion,
        usuarioId: v.usuarioId,
        sucursalId: v.sucursalId,
        metodoPago: v.metodoPago,
        total: Number(v.total),
        detalles: v.detalles.map((d) => ({
          id: d.id,
          stockId: d.stockId,
          ubicacionId: d.ubicacionId,
          nombre: d.nombreProducto ?? d.medicamento.nombre,
          lote: d.lote.numeroLote,
          cantidad: d.cantidad,
          precioUnitario: Number(d.precioUnitario),
          subtotal: Number(d.subtotal),
        })),
      })),
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    if (error instanceof BranchAccessError) return error.toResponse();
    console.error("Error al consultar el historial privado");
    return Response.json(
      { error: "No se pudo cargar el historial." },
      { status: 503 },
    );
  }
}

export async function POST(request: Request) {
  const user = await currentPrivateUser();
  if (!user)
    return Response.json({ error: "Debes iniciar sesión." }, { status: 401 });
  if (!canOperate(user, "pos"))
    return Response.json(
      { error: "Sin permiso de punto de venta." },
      { status: 403 },
    );
  const parsed = saleSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success)
    return Response.json(
      { error: parsed.error.issues[0]?.message ?? "Datos de venta inválidos." },
      { status: 400 },
    );
  try {
    const sale = await confirmSale(parsed.data, user).catch(
      (error: unknown) => {
        if (
          isTransactionConflict(error) ||
          (error instanceof Prisma.PrismaClientKnownRequestError &&
            error.code === "P2002")
        ) {
          return confirmSale(parsed.data, user);
        }
        throw error;
      },
    );
    return Response.json(
      {
        id: sale.id,
        total: Number(sale.total),
        vuelto: sale.vuelto === null ? null : Number(sale.vuelto),
      },
      { status: 201 },
    );
  } catch (error) {
    if (error instanceof BranchAccessError) return error.toResponse();
    if (error instanceof Error && !("code" in error))
      return Response.json({ error: error.message }, { status: 409 });
    return Response.json(
      {
        error: "No se pudo confirmar el registro. Reintenta el mismo cobro.",
      },
      { status: 503 },
    );
  }
}
export async function PATCH(request: Request) {
  const user = await currentPrivateUser();
  if (!user || !canOperate(user, "ventas_anular"))
    return Response.json(
      { error: "Sin permiso para anular ventas." },
      { status: 403 },
    );
  const parsed = z
    .object({
      id: z.number().int().positive(),
      motivo: z.string().trim().min(5).max(500),
    })
    .safeParse(await request.json().catch(() => null));
  if (!parsed.success)
    return Response.json(
      { error: "Indica la venta y el motivo de anulación." },
      { status: 400 },
    );
  const sucursalId = branchScope(user);
  if (sucursalId === 0)
    return new BranchAccessError(branchAssignmentMessage).toResponse();
  let result: number;
  try {
    result = await prismaPrivada.$transaction(
      async (tx) => {
        const actualizadas = await tx.venta.updateManyAndReturn({
          where: {
            id: parsed.data.id,
            estado: "CONFIRMADA",
            sucursalId,
            devolucionesCliente: { none: {} },
          },
          data: {
            estado: "ANULADA",
            anuladaPor: user.id,
            anuladaEn: new Date(),
            motivoAnulacion: parsed.data.motivo,
          },
          select: { id: true, sucursalId: true },
        });
        const [venta] = actualizadas;
        if (venta)
          await registrarEvento(tx, "privada", user.id, {
            accion: "DECIDIR",
            entidad: "VENTA",
            entidadId: venta.id,
            sucursalId: venta.sucursalId,
            motivo: "ANULACION",
          });
        return actualizadas.length;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  } catch (error) {
    if (isTransactionConflict(error))
      return Response.json(
        {
          error:
            "La venta está siendo modificada. Revisa sus devoluciones y reintenta.",
        },
        { status: 409 },
      );
    throw error;
  }
  return result === 1
    ? Response.json({
        success: true,
        mensaje: "Venta anulada. No se reincorporaron unidades al inventario.",
      })
    : Response.json(
        {
          error:
            "La venta no existe, ya fue anulada o tiene devoluciones con reembolso.",
        },
        { status: 409 },
      );
}
