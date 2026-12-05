import { Prisma } from "@/generated/privada/client";
import { registrarEvento } from "@/lib/auditoria/eventos";
import { prismaPrivada } from "@/lib/db/prisma-privada";
import { currentPrivateUser } from "@/lib/private/auth";
import {
  BranchAccessError,
  branchScope,
  requireBranch,
} from "@/lib/private/branch-access";
import { roleHasPermission } from "@/lib/private/permissions";
import {
  consultarRecetaPos,
  RecetaError,
  revisarReceta,
} from "@/lib/private/recetas";
import {
  consultaRecetaSchema,
  revisionRecetaSchema,
} from "@/lib/validation/recetas";

const headers = { "Cache-Control": "private, no-store" };
const responder = (error: string, status: number) =>
  Response.json({ error }, { status, headers });

function errorReceta(error: unknown) {
  if (error instanceof BranchAccessError) return responder(error.message, 403);
  if (error instanceof RecetaError) return responder(error.message, 409);
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === "P2002")
      return responder(
        "El documento ya fue registrado. Busca la receta en Recetas.",
        409,
      );
    if (error.code === "P2034")
      return responder(
        "Otra operación modificó los datos. Revisa el registro e intenta nuevamente.",
        409,
      );
  }
  return responder("No se pudo completar la solicitud de receta.", 503);
}

export async function GET(request: Request) {
  const user = await currentPrivateUser();
  if (!user) return responder("Debes iniciar sesión.", 401);
  if (!roleHasPermission(user.rol, "pos"))
    return responder("Sin acceso al POS.", 403);
  const parsed = consultaRecetaSchema.safeParse(
    Object.fromEntries(new URL(request.url).searchParams),
  );
  if (!parsed.success)
    return responder(
      parsed.error.issues[0]?.message ??
        "Revisa el número de receta, RUT y sucursal.",
      400,
    );
  try {
    const { id, sucursalId, pacienteRut } = parsed.data;
    requireBranch(branchScope(user), sucursalId);
    const receta = await consultarRecetaPos(id, sucursalId, pacienteRut);
    await registrarEvento(prismaPrivada, "privada", user.id, {
      accion: "CONSULTAR",
      entidad: "RECETA",
      entidadId: receta?.id,
      sucursalId,
      motivo: "FICHA",
      resultado: receta ? "PERMITIDO" : "NO_ENCONTRADO",
    });
    return receta
      ? Response.json(receta, { headers })
      : responder(
          "No se encontró una receta revisada con ese número y RUT en esta sucursal.",
          404,
        );
  } catch (error) {
    return errorReceta(error);
  }
}

export async function POST(request: Request) {
  const user = await currentPrivateUser();
  if (!user) return responder("Debes iniciar sesión.", 401);
  if (
    !roleHasPermission(user.rol, "pos") ||
    !roleHasPermission(user.rol, "recetas_validar")
  )
    return responder("Tu rol no puede aprobar ni rechazar recetas.", 403);
  const parsed = revisionRecetaSchema.safeParse(
    await request.json().catch(() => null),
  );
  if (!parsed.success)
    return responder(
      parsed.error.issues[0]?.message ?? "Revisa los datos del documento.",
      400,
    );
  try {
    requireBranch(branchScope(user), parsed.data.sucursalId);
    return Response.json(await revisarReceta(parsed.data, user.id), {
      status: 201,
      headers,
    });
  } catch (error) {
    return errorReceta(error);
  }
}
