import { Prisma } from "@/generated/asistencial/client";
import {
  DispensacionError,
  dispensar,
  recuperarEntregaHistorica,
} from "@/lib/asistencial/dispensacion";
import { ErrorTrazabilidad } from "@/lib/asistencial/operaciones-inventario";
import { registrarSolicitud } from "@/lib/asistencial/recetas";
import { canOperate } from "@/lib/fefo";
import {
  dispensacionSchema,
  solicitudDispensacionSchema,
} from "@/lib/validation/dispensacion";
import { datosInvalidos, usuarioAsistencial } from "../_auth";

export async function POST(request: Request) {
  const auth = await usuarioAsistencial("pos");
  if (auth.error) return auth.error;
  const body = await request.json().catch(() => null);
  try {
    if (body && typeof body === "object" && !("recetaId" in body)) {
      const legacy = dispensacionSchema.safeParse(body);
      if (!legacy.success) return datosInvalidos(legacy.error.issues);
      const previa = legacy.data.pendienteId
        ? await dispensar(legacy.data, auth.user.id)
        : await recuperarEntregaHistorica(legacy.data, auth.user.id);
      if (previa)
        return Response.json(previa, {
          status: 201,
          headers: { "Cache-Control": "no-store" },
        });
      return Response.json(
        { error: "Registra o selecciona una receta antes de dispensar." },
        { status: 409 },
      );
    }
    const parsed = solicitudDispensacionSchema.safeParse(body);
    if (!parsed.success) return datosInvalidos(parsed.error.issues);
    const puedeControlar = canOperate(auth.user, "controlados_firmar");
    if (parsed.data.controlada && !puedeControlar)
      return Response.json(
        { error: "Tu rol no puede registrar entregas controladas." },
        { status: 403 },
      );
    const d = await registrarSolicitud(
      parsed.data,
      auth.user.id,
      puedeControlar,
    );
    return Response.json(
      { id: d.id },
      { status: 201, headers: { "Cache-Control": "no-store" } },
    );
  } catch (e) {
    if (e instanceof DispensacionError || e instanceof ErrorTrazabilidad)
      return Response.json({ error: e.message }, { status: 409 });
    if (
      e instanceof Prisma.PrismaClientKnownRequestError &&
      (e.code === "P2034" || e.code === "P2002")
    )
      return Response.json(
        { error: "Otro usuario modificó los datos. Intenta nuevamente." },
        { status: 409 },
      );
    console.error("Error al registrar la dispensación");
    return Response.json(
      { error: "No se pudo registrar la entrega." },
      { status: 500 },
    );
  }
}
