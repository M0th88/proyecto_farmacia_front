import { z } from "zod";
import { autorizarAdjunto } from "@/lib/auditoria/adjuntos";
import { registrarEvento } from "@/lib/auditoria/eventos";
import { isPharmacy } from "@/lib/auth/pharmacies";
import { getPharmacyUser } from "@/lib/auth/session";
import { pharmacyDb } from "@/lib/db/pharmacy-db";
import { branchScope } from "@/lib/private/branch-access";
import { roleHasPermission } from "@/lib/private/permissions";
import {
  categoriaAdjunto,
  extensionAdjunto,
  formatosAdjunto,
} from "@/lib/types/auditoria";

const headers = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
};

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ farmacia: string; id: string }> },
) {
  const { farmacia, id } = await params;
  if (!isPharmacy(farmacia) || !z.uuid().safeParse(id).success)
    return new Response(null, { status: 404, headers });
  const user = await getPharmacyUser(farmacia);
  if (!user) return new Response(null, { status: 401, headers });
  const db = pharmacyDb(farmacia);
  const metadata = roleHasPermission(user.rol, "adjuntos_protegidos")
    ? await db.adjuntoPrivado.findUnique({
        where: { id },
        select: { tipo: true, entidadId: true, sucursalId: true, mime: true },
      })
    : null;
  const tipo = categoriaAdjunto.safeParse(metadata?.tipo);
  const mime = formatosAdjunto.find((formato) => formato === metadata?.mime);
  const acceso =
    metadata && tipo.success && mime
      ? await autorizarAdjunto(farmacia, user, tipo.data, metadata.entidadId)
      : null;
  if (
    !acceso ||
    "estado" in acceso ||
    acceso.sucursalId !== metadata?.sucursalId ||
    !tipo.success ||
    !mime
  ) {
    await registrarEvento(db, farmacia, user.id, {
      accion: "DESCARGAR",
      entidad: "ADJUNTO",
      motivo: "PERMISO",
      resultado: "DENEGADO",
      sucursalId: farmacia === "privada" ? branchScope(user) || null : null,
    });
    return new Response(null, { status: 404, headers });
  }
  const adjunto = await db.adjuntoPrivado.findUnique({
    where: { id },
    select: { contenido: true },
  });
  if (!adjunto) return new Response(null, { status: 404, headers });
  await registrarEvento(db, farmacia, user.id, {
    accion: "DESCARGAR",
    entidad: "ADJUNTO",
    entidadId: id,
    motivo: "DOCUMENTO",
    sucursalId: acceso.sucursalId,
    datos: { tipoAdjunto: tipo.data, registroId: metadata.entidadId },
  });
  return new Response(new Uint8Array(adjunto.contenido), {
    headers: {
      ...headers,
      "Content-Type": mime,
      "Content-Disposition": `attachment; filename="adjunto-${id}.${extensionAdjunto[mime]}"`,
    },
  });
}
