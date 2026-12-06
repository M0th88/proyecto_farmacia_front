import { pharmacyRoute } from "@/lib/auth/pharmacy-route";
import { getPharmacyUser } from "@/lib/auth/session";
import { ErrorRam, registrarCaso } from "@/lib/farmacovigilancia/casos";
import { BranchAccessError } from "@/lib/private/branch-access";
import { datosRam } from "@/lib/types/farmacovigilancia";

export const POST = pharmacyRoute(async (request, farmacia, db) => {
  const user = await getPharmacyUser(farmacia);
  if (!user)
    return Response.json({ error: "Debes iniciar sesión." }, { status: 401 });
  const datos = datosRam.safeParse(await request.json().catch(() => null));
  if (!datos.success)
    return Response.json(
      { error: datos.error.issues[0].message },
      { status: 400 },
    );
  try {
    return Response.json(await registrarCaso(farmacia, user, datos.data, db), {
      status: 201,
    });
  } catch (error) {
    if (error instanceof BranchAccessError) return error.toResponse();
    if (error instanceof ErrorRam)
      return Response.json({ error: error.message }, { status: error.estado });
    return Response.json(
      { error: "No se pudo registrar el caso." },
      { status: 500 },
    );
  }
});
