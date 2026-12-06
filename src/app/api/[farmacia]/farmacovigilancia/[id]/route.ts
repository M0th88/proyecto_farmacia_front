import { registrarEvento } from "@/lib/auditoria/eventos";
import { isPharmacy } from "@/lib/auth/pharmacies";
import { getPharmacyUser } from "@/lib/auth/session";
import { pharmacyDb } from "@/lib/db/pharmacy-db";
import {
  accesoRam,
  actualizarCaso,
  ErrorRam,
  esReferente,
} from "@/lib/farmacovigilancia/casos";
import { BranchAccessError } from "@/lib/private/branch-access";
import { idRegistro } from "@/lib/types/auditoria";
import { cambioRam, seriedadRam } from "@/lib/types/farmacovigilancia";

type Params = { params: Promise<{ farmacia: string; id: string }> };
const headers = { "Cache-Control": "private, no-store" };

async function manejar(
  request: Request,
  { params }: Params,
  exportar: boolean,
) {
  const { farmacia, id: raw } = await params;
  const id = idRegistro.safeParse(Number(raw)).data;
  if (!id || !isPharmacy(farmacia))
    return new Response(null, { status: 404, headers });
  const user = await getPharmacyUser(farmacia);
  if (!user)
    return Response.json(
      { error: "Debes iniciar sesión." },
      { status: 401, headers },
    );
  const db = pharmacyDb(farmacia);
  try {
    if (!exportar) {
      const datos = cambioRam.safeParse(await request.json().catch(() => null));
      if (!datos.success)
        return Response.json(
          { error: datos.error.issues[0].message },
          { status: 400, headers },
        );
      return Response.json(
        await actualizarCaso(farmacia, user, id, datos.data, db),
        { headers },
      );
    }
    const caso = await db.casoRam.findFirst({
      where: { id, ...accesoRam(farmacia, user) },
    });
    if (!caso) return new Response(null, { status: 404, headers });
    if (
      !esReferente(caso, user) ||
      !["LISTA", "NOTIFICADA", "CERRADA"].includes(caso.estado)
    )
      return Response.json(
        {
          error:
            "La ficha se habilita al completar la revisión por el referente.",
        },
        { status: 403, headers },
      );
    const texto = [
      "SIMULACIÓN · Ficha interna de sospecha de RAM",
      `Caso #${id} · Farmacia ${farmacia}`,
      `Paciente: ${caso.pacienteRef}`,
      `Medicamento: ${caso.medicamentoNombre}`,
      `Lote: ${caso.numeroLote ?? "Pendiente de confirmar"}`,
      `Administración: ${caso.administradaEn?.toISOString() ?? "Pendiente"}`,
      `Inicio de la reacción: ${caso.observadaEn.toISOString()}`,
      `Toma de conocimiento: ${caso.conocidaEn.toISOString()}`,
      `Reacción: ${caso.reaccion}`,
      `Seriedad: ${seriedadRam[caso.seriedad as keyof typeof seriedadRam]}`,
      `Evolución y medidas: ${caso.evolucion}`,
      `Referente: usuario #${caso.referenteId}`,
    ].join("\n");
    await registrarEvento(db, farmacia, user.id, {
      accion: "EXPORTAR",
      entidad: "CASO_RAM",
      entidadId: id,
      sucursalId: caso.sucursalId,
      motivo: "EXPORTACION",
    });
    return new Response(texto, {
      headers: {
        ...headers,
        "Content-Disposition": `attachment; filename="simulacion-ram-${id}.txt"`,
        "Content-Type": "text/plain; charset=utf-8",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    if (error instanceof BranchAccessError) return error.toResponse();
    if (error instanceof ErrorRam)
      return Response.json(
        { error: error.message },
        { status: error.estado, headers },
      );
    if (
      error &&
      typeof error === "object" &&
      "code" in error &&
      error.code === "P2002"
    )
      return Response.json(
        { error: "Ese folio simulado ya está registrado en otro caso." },
        { status: 409, headers },
      );
    return Response.json(
      { error: "No se pudo completar la operación." },
      { status: 500, headers },
    );
  }
}

export const PATCH = (request: Request, params: Params) =>
  manejar(request, params, false);
export const GET = (request: Request, params: Params) =>
  manejar(request, params, true);
