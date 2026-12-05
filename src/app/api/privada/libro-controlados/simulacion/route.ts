import { z } from "zod";
import { registrarEvento } from "@/lib/auditoria/eventos";
import { prismaPrivada } from "@/lib/db/prisma-privada";
import { canOperate } from "@/lib/fefo";
import { currentPrivateUser } from "@/lib/private/auth";
import {
  BranchAccessError,
  branchScope,
  requireBranch,
} from "@/lib/private/branch-access";
import { rangoReporte } from "@/lib/private/reportes";
import { reportesXlsx } from "@/lib/private/reportes-export";
import { reportesSimulacion } from "@/lib/private/simulacion-controlados";
import { idLibro } from "@/lib/types/controlados";

const consulta = z.object({
  sucursalId: z.coerce.number().pipe(idLibro),
  desde: z.iso.date(),
  hasta: z.iso.date(),
});

export async function GET(request: Request) {
  const user = await currentPrivateUser();
  if (!user)
    return Response.json({ error: "Debes iniciar sesión." }, { status: 401 });
  if (
    !canOperate(user, "controlados") &&
    !canOperate(user, "controlados_firmar")
  )
    return Response.json(
      { error: "Sin acceso al Libro de Controlados." },
      { status: 403 },
    );
  const parsed = consulta.safeParse(
    Object.fromEntries(new URL(request.url).searchParams),
  );
  if (!parsed.success)
    return Response.json(
      { error: "Indica una sucursal y un período válidos." },
      { status: 400 },
    );
  const { sucursalId, desde, hasta } = parsed.data;
  const rango = rangoReporte(desde, hasta);
  if ("error" in rango)
    return Response.json({ error: rango.error }, { status: 400 });
  try {
    requireBranch(branchScope(user), sucursalId);
    const reportes = await reportesSimulacion(sucursalId, rango);
    const archivo = await reportesXlsx(reportes);
    await registrarEvento(prismaPrivada, "privada", user.id, {
      accion: "EXPORTAR",
      entidad: "REPORTE",
      entidadId: "simulacion-scep",
      sucursalId,
      motivo: "EXPORTACION",
      datos: { formato: "xlsx" },
    });
    return new Response(new Uint8Array(archivo), {
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="simulacion-scep-${sucursalId}-${desde}_${hasta}.xlsx"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    if (error instanceof BranchAccessError) return error.toResponse();
    console.error("Error al generar la simulación SCEP");
    return Response.json(
      { error: "No se pudo generar la simulación." },
      { status: 500 },
    );
  }
}
