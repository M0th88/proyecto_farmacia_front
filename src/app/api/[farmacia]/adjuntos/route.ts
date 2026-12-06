import { autorizarAdjunto, leerArchivo } from "@/lib/auditoria/adjuntos";
import { fechaRevision, registrarEvento } from "@/lib/auditoria/eventos";
import { isPharmacy } from "@/lib/auth/pharmacies";
import { getPharmacyUser } from "@/lib/auth/session";
import { pharmacyDb } from "@/lib/db/pharmacy-db";
import { branchScope } from "@/lib/private/branch-access";
import { consultaAdjunto } from "@/lib/types/auditoria";

type Params = { params: Promise<{ farmacia: string }> };
const headers = { "Cache-Control": "private, no-store" };

async function manejar(
  request: Request,
  { params }: Params,
  escritura: boolean,
) {
  const { farmacia } = await params;
  if (!isPharmacy(farmacia))
    return new Response(null, { status: 404, headers });
  const user = await getPharmacyUser(farmacia);
  if (!user)
    return Response.json(
      { error: "Debes iniciar sesión." },
      { status: 401, headers },
    );
  const consulta = consultaAdjunto.safeParse(
    Object.fromEntries(new URL(request.url).searchParams),
  );
  if (!consulta.success)
    return Response.json(
      { error: "Registro inválido." },
      { status: 400, headers },
    );
  const { tipo, entidadId } = consulta.data;
  const db = pharmacyDb(farmacia);
  const acceso = await autorizarAdjunto(
    farmacia,
    user,
    tipo,
    entidadId,
    escritura,
  );
  if ("estado" in acceso) {
    await registrarEvento(db, farmacia, user.id, {
      accion: escritura ? "ADJUNTAR" : "CONSULTAR",
      entidad: "ADJUNTO",
      motivo: "PERMISO",
      resultado: "DENEGADO",
      sucursalId: farmacia === "privada" ? branchScope(user) || null : null,
    });
    return Response.json(
      { error: "El registro no está disponible para tu cuenta." },
      { status: acceso.estado, headers },
    );
  }
  const { sucursalId } = acceso;
  if (!escritura) {
    const adjuntos = await db.adjuntoPrivado.findMany({
      where: { tipo, entidadId, sucursalId },
      orderBy: { creadoEn: "desc" },
      select: {
        id: true,
        tamano: true,
        mime: true,
        creadoEn: true,
        revisarDesde: true,
      },
    });
    await registrarEvento(db, farmacia, user.id, {
      accion: "CONSULTAR",
      entidad: "ADJUNTO",
      entidadId,
      sucursalId,
      motivo: "LISTADO",
      datos: { cantidad: adjuntos.length, tipoAdjunto: tipo },
    });
    return Response.json(adjuntos, { headers });
  }
  const archivo = await leerArchivo(request);
  if ("estado" in archivo)
    return Response.json(
      { error: archivo.error },
      { status: archivo.estado, headers },
    );
  const adjunto = await db.$transaction(async (tx) => {
    const row = await tx.adjuntoPrivado.create({
      data: {
        ...archivo,
        tipo,
        entidadId,
        sucursalId,
        creadoPor: user.id,
        revisarDesde: fechaRevision(tipo),
      },
      select: {
        id: true,
        tamano: true,
        mime: true,
        creadoEn: true,
        revisarDesde: true,
      },
    });
    await registrarEvento(tx, farmacia, user.id, {
      accion: "ADJUNTAR",
      entidad: "ADJUNTO",
      entidadId: row.id,
      sucursalId,
      motivo: "DOCUMENTO",
      datos: { tipoAdjunto: tipo, registroId: entidadId },
    });
    return row;
  });
  return Response.json(adjunto, { status: 201, headers });
}

export const GET = (request: Request, params: Params) =>
  manejar(request, params, false);
export const POST = (request: Request, params: Params) =>
  manejar(request, params, true);
