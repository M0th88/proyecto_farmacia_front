import { z } from "zod";
import { Prisma } from "@/generated/asistencial/client";
import { DispensacionError } from "@/lib/asistencial/dispensacion";
import {
  pendientesDispensacion,
  recetasPaciente,
  registrarReceta,
} from "@/lib/asistencial/recetas";
import { registrarEvento } from "@/lib/auditoria/eventos";
import { prismaAsistencial as db } from "@/lib/db/prisma-asistencial";
import {
  recetaAsistencialSchema,
  rutSchema,
} from "@/lib/validation/dispensacion";
import { datosInvalidos, usuarioAsistencial } from "../_auth";

const sinCache = { "Cache-Control": "private, no-store" };

export async function GET(request: Request) {
  const auth = await usuarioAsistencial("pos");
  if (auth.error) return auth.error;
  const params = new URL(request.url).searchParams;
  if (params.has("rut")) {
    const rut = rutSchema("RUT del paciente").safeParse(params.get("rut"));
    if (!rut.success) return datosInvalidos(rut.error.issues);
    const id = z.coerce
      .number()
      .int()
      .positive()
      .max(2_147_483_647)
      .optional()
      .safeParse(params.get("id") ?? undefined);
    if (!id.success) return datosInvalidos(id.error.issues);
    const recetas = await recetasPaciente(rut.data, id.data);
    await registrarEvento(db, "asistencial", auth.user.id, {
      accion: "CONSULTAR",
      entidad: "RECETA",
      entidadId: id.data,
      motivo: "FICHA",
    });
    return Response.json(recetas, { headers: sinCache });
  }
  const pagina = z.coerce
    .number()
    .int()
    .min(0)
    .max(10_000)
    .safeParse(params.get("pagina") ?? 0);
  if (!pagina.success) return datosInvalidos(pagina.error.issues);
  const bandeja = await pendientesDispensacion(
    pagina.data,
    params.get("estado") === "resueltos",
  );
  await registrarEvento(db, "asistencial", auth.user.id, {
    accion: "CONSULTAR",
    entidad: "DISPENSACION",
    motivo: "LISTADO",
  });
  return Response.json(bandeja, { headers: sinCache });
}

export async function POST(request: Request) {
  const auth = await usuarioAsistencial("pos");
  if (auth.error) return auth.error;
  const parsed = recetaAsistencialSchema.safeParse(
    await request.json().catch(() => null),
  );
  if (!parsed.success) return datosInvalidos(parsed.error.issues);
  try {
    return Response.json(await registrarReceta(parsed.data, auth.user.id), {
      status: 201,
    });
  } catch (error) {
    if (error instanceof DispensacionError)
      return Response.json({ error: error.message }, { status: 409 });
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      ["P2002", "P2034"].includes(error.code)
    )
      return Response.json(
        {
          error:
            "El registro cambió. Revisa las recetas del paciente y vuelve a intentar.",
        },
        { status: 409 },
      );
    console.error("Error al registrar la receta asistencial");
    return Response.json(
      { error: "No se pudo registrar la receta." },
      { status: 500 },
    );
  }
}
