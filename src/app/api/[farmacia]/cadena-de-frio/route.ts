import { pharmacyRoute } from "@/lib/auth/pharmacy-route";
import { getPharmacyUser } from "@/lib/auth/session";
import { canOperate } from "@/lib/fefo";
import {
  CadenaFrioError,
  ejecutarCadenaFrio,
} from "@/lib/inventario/cadena-de-frio";
import {
  BranchAccessError,
  branchScope,
  requireBranch,
} from "@/lib/private/branch-access";
import { cadenaFrioSchema } from "@/lib/types/cadena-de-frio";

export const POST = pharmacyRoute(async (request, farmacia, db) => {
  const user = await getPharmacyUser(farmacia);
  if (!user || !canOperate(user, "inventario"))
    return Response.json(
      { error: "Sin acceso a inventario." },
      { status: user ? 403 : 401 },
    );
  const parsed = cadenaFrioSchema.safeParse(
    await request.json().catch(() => null),
  );
  if (!parsed.success)
    return Response.json(
      {
        error:
          parsed.error.issues[0]?.message ?? "Revisa los datos ingresados.",
      },
      { status: 400 },
    );
  const input = parsed.data;
  if (
    (input.accion === "EQUIPO" && !canOperate(user, "inventario_configurar")) ||
    (input.accion === "PRODUCTO" && user.rol.nombre !== "Administrador") ||
    (input.accion === "DECISION" && !canOperate(user, "inventario_liberar"))
  )
    return Response.json(
      { error: "Tu rol no tiene permiso para esta acción." },
      { status: 403 },
    );
  const scope = farmacia === "privada" ? branchScope(user) : undefined;
  try {
    requireBranch(scope);
    return Response.json(
      await ejecutarCadenaFrio(
        db,
        farmacia,
        scope,
        user.id,
        input,
        canOperate(user, "controlados_firmar"),
      ),
      { status: 201 },
    );
  } catch (error) {
    if (error instanceof BranchAccessError) return error.toResponse();
    if (error instanceof CadenaFrioError)
      return Response.json({ error: error.message }, { status: 409 });
    if (error && typeof error === "object" && "code" in error) {
      if (error.code === "P2002" || error.code === "P2034")
        return Response.json(
          {
            error:
              "El equipo, la ubicación o la operación ya tiene un registro. Actualiza e intenta nuevamente.",
          },
          { status: 409 },
        );
      if (error.code === "P2003" || error.code === "P2025")
        return Response.json(
          {
            error:
              "La ubicación o el fármaco seleccionado ya no está disponible.",
          },
          { status: 409 },
        );
    }
    console.error("Cadena de frío:", error);
    return Response.json(
      { error: "No se pudo guardar el registro." },
      { status: 500 },
    );
  }
});
