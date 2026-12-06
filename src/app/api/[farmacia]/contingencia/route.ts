import { z } from "zod";
import { pharmacyRoute } from "@/lib/auth/pharmacy-route";
import { getPharmacyUser } from "@/lib/auth/session";
import { conciliar, puedeConciliar } from "@/lib/contingencia/conciliacion";
import { ErrorContingencia, leerPlanilla } from "@/lib/contingencia/planilla";
import { plantillaContingencia } from "@/lib/types/contingencia";

const headers = { "Cache-Control": "private, no-store" };
export const GET = pharmacyRoute(async (_request, farmacia) => {
  const user = await getPharmacyUser(farmacia);
  if (!user || !puedeConciliar(user))
    return new Response(null, { status: user ? 403 : 401, headers });
  return new Response(plantillaContingencia(farmacia), {
    headers: {
      ...headers,
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="contingencia-${farmacia}.csv"`,
    },
  });
});

export const POST = pharmacyRoute(async (request, farmacia, db) => {
  const user = await getPharmacyUser(farmacia);
  if (!user || !puedeConciliar(user))
    return Response.json(
      { error: "Tu cuenta no tiene acceso a esta conciliación." },
      { status: user ? 403 : 401, headers },
    );
  if (Number(request.headers.get("content-length")) > 300_000)
    return Response.json(
      { error: "El archivo es demasiado grande." },
      { status: 413, headers },
    );
  const datos = z
    .object({
      texto: z.string().max(150_000),
      confirmar: z.array(z.string().max(52)).max(30).default([]),
    })
    .safeParse(await request.json().catch(() => null));
  if (!datos.success)
    return Response.json(
      { error: "Revisa el archivo de contingencia." },
      { status: 400, headers },
    );
  try {
    const previstas = leerPlanilla(farmacia, datos.data.texto);
    const confirmar = new Set(datos.data.confirmar);
    const resultados = [];
    for (const op of previstas)
      resultados.push(
        await conciliar(farmacia, user, op, confirmar.has(op.clave), db),
      );
    return Response.json(resultados, { headers });
  } catch (error) {
    if (error instanceof ErrorContingencia)
      return Response.json({ error: error.message }, { status: 400, headers });
    return Response.json(
      { error: "No se pudo procesar la planilla." },
      { status: 500, headers },
    );
  }
});
