import type { Prisma } from "@/generated/privada/client";

type BranchUser = { rol: { nombre: string }; sucursalId: number | null };

/** undefined = administrador; 0 = cuenta pendiente de asignación. */
export function branchScope(user: BranchUser): number | undefined {
  return user.rol.nombre === "Administrador"
    ? undefined
    : (user.sucursalId ?? 0);
}

export const branchAssignmentMessage =
  "Tu cuenta no tiene sucursal asignada. Solicita a un administrador que la asigne en Usuarios.";

export class BranchAccessError extends Error {
  toResponse() {
    return Response.json({ error: this.message }, { status: 403 });
  }
}

export function requireBranch(
  scope: number | undefined,
  target: number | null | undefined = scope,
) {
  if (scope === 0) throw new BranchAccessError(branchAssignmentMessage);
  if (scope !== undefined && target !== scope)
    throw new BranchAccessError("La operación está fuera de tu sucursal.");
}

/** Los cambios del lote se aplican en todas las ubicaciones que lo comparten. */
export async function requireLocalLot(
  tx: Prisma.TransactionClient,
  scope: number | undefined,
  loteId: number,
) {
  if (scope === undefined) return;
  requireBranch(scope);
  const stocks = await tx.stock.findMany({
    where: { loteId },
    select: { ubicacion: { select: { sucursalId: true } } },
  });
  if (
    !stocks.length ||
    stocks.some(({ ubicacion }) => ubicacion.sucursalId !== scope)
  )
    throw new BranchAccessError(
      "Solicita a un administrador que revise el lote compartido o sin sucursal.",
    );
}
