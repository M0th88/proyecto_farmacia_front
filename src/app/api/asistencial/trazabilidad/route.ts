import { Prisma } from "@/generated/asistencial/client";
import {
  clasificarControlado,
  revisarRecetaInstitucional,
} from "@/lib/asistencial/controlados";
import {
  corregirEntrega,
  ErrorTrazabilidad,
  retirarLote,
  trasladarStock,
} from "@/lib/asistencial/operaciones-inventario";
import { getAsistencialUser } from "@/lib/auth/session";
import { canOperate } from "@/lib/fefo";
import { operacionAsistencialSchema } from "@/lib/types/trazabilidad-asistencial";
import { datosInvalidos } from "../_auth";

export async function POST(request: Request) {
  const user = await getAsistencialUser();
  if (!user)
    return Response.json({ error: "Debes iniciar sesión." }, { status: 401 });
  const parsed = operacionAsistencialSchema.safeParse(
    await request.json().catch(() => null),
  );
  if (!parsed.success) return datosInvalidos(parsed.error.issues);
  const input = parsed.data;
  const controlar = canOperate(user, "controlados_firmar");
  const inventario =
    canOperate(user, "inventario") && canOperate(user, "inventario_liberar");
  const dispensar = canOperate(user, "pos");
  const autorizado =
    input.accion === "CLASIFICAR"
      ? controlar
      : input.accion === "REVISAR"
        ? controlar && dispensar
        : inventario && (input.accion !== "CORREGIR" || dispensar);
  if (!autorizado)
    return Response.json(
      { error: "Tu rol no tiene permiso para esta acción." },
      { status: 403 },
    );
  try {
    const resultado =
      input.accion === "RETIRAR"
        ? await retirarLote(input, user.id)
        : input.accion === "TRASLADAR"
          ? await trasladarStock(input, user.id, controlar)
          : input.accion === "CORREGIR"
            ? await corregirEntrega(input, user.id, controlar)
            : input.accion === "CLASIFICAR"
              ? await clasificarControlado(input, user.id)
              : await revisarRecetaInstitucional(input, user.id);
    return Response.json(resultado, { status: 201 });
  } catch (error) {
    if (error instanceof ErrorTrazabilidad)
      return Response.json({ error: error.message }, { status: 409 });
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      ["P2034", "P2002"].includes(error.code)
    )
      return Response.json(
        {
          error: "El registro cambió. Vuelve a intentar con los mismos datos.",
        },
        { status: 409 },
      );
    console.error("Error al registrar trazabilidad asistencial");
    return Response.json(
      { error: "No se pudo guardar el registro." },
      { status: 500 },
    );
  }
}
