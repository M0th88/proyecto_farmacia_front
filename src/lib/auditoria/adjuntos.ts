import "server-only";
import type { Pharmacy } from "@/lib/auth/pharmacies";
import type { getPharmacyUser } from "@/lib/auth/session";
import { pharmacyDb } from "@/lib/db/pharmacy-db";
import { prismaAsistencial } from "@/lib/db/prisma-asistencial";
import { prismaPrivada } from "@/lib/db/prisma-privada";
import {
  accesoRam,
  ErrorRam,
  esReferente,
} from "@/lib/farmacovigilancia/casos";
import { BranchAccessError, branchScope } from "@/lib/private/branch-access";
import {
  canAccessSection,
  roleHasPermission,
  rolePermissions,
} from "@/lib/private/permissions";
import {
  formatosAdjunto,
  limiteAdjunto,
  type TipoAdjunto,
} from "@/lib/types/auditoria";

type Usuario = NonNullable<Awaited<ReturnType<typeof getPharmacyUser>>>;
type Acceso = { sucursalId: number | null } | { estado: 403 | 404 };

export async function autorizarAdjunto(
  farmacia: Pharmacy,
  user: Usuario,
  tipo: TipoAdjunto,
  id: number,
  escritura = false,
): Promise<Acceso> {
  const permite = (permiso: Parameters<typeof roleHasPermission>[1]) =>
    roleHasPermission(user.rol, permiso);
  if (!permite("adjuntos_protegidos")) return { estado: 403 };
  let sucursalId: number | null = null;
  if (tipo === "FICHA_CLINICA") {
    if (farmacia !== "asistencial") return { estado: 404 };
    if (!permite("pos")) return { estado: 403 };
    if (
      !(await prismaAsistencial.paciente.findUnique({
        where: { id },
        select: { id: true },
      }))
    )
      return { estado: 404 };
  } else if (tipo === "RECETA") {
    if (farmacia !== "privada") return { estado: 404 };
    if (
      !canAccessSection(rolePermissions(user.rol), "/recetas") ||
      (escritura && !(permite("pos") && permite("recetas_validar")))
    )
      return { estado: 403 };
    const receta = await prismaPrivada.receta.findUnique({
      where: { id },
      select: { sucursalId: true, venta: { select: { sucursalId: true } } },
    });
    if (!receta) return { estado: 404 };
    sucursalId = receta.sucursalId ?? receta.venta?.sucursalId ?? null;
  } else if (tipo === "INCIDENTE_FRIO") {
    if (!permite("inventario") || (escritura && !permite("inventario_liberar")))
      return { estado: 403 };
    const db = pharmacyDb(farmacia);
    const incidente = await db.incidenteFrio.findUnique({
      where: { id },
      select: { equipo: { select: { ubicacionId: true } } },
    });
    if (!incidente) return { estado: 404 };
    if (farmacia === "privada") {
      const ubicacion = await prismaPrivada.ubicacionInventario.findUnique({
        where: { id: incidente.equipo.ubicacionId },
        select: { sucursalId: true },
      });
      sucursalId = ubicacion?.sucursalId ?? null;
    }
  } else if (tipo === "CASO_RAM") {
    try {
      const caso = await pharmacyDb(farmacia).casoRam.findFirst({
        where: { ...accesoRam(farmacia, user), id },
        select: { sucursalId: true, referenteId: true, estado: true },
      });
      if (!caso) return { estado: 404 };
      if (escritura && (caso.estado === "CERRADA" || !esReferente(caso, user)))
        return { estado: 403 };
      sucursalId = caso.sucursalId;
    } catch (error) {
      if (error instanceof BranchAccessError || error instanceof ErrorRam)
        return { estado: 403 };
      throw error;
    }
  } else {
    if (farmacia !== "privada") return { estado: 404 };
    if (
      !permite("controlados_firmar") &&
      (escritura || !permite("controlados"))
    )
      return { estado: 403 };
    const registro = await prismaPrivada.registroControlado.findUnique({
      where: { id },
      select: { sucursalId: true },
    });
    if (!registro) return { estado: 404 };
    sucursalId = registro.sucursalId;
  }
  const alcance = farmacia === "privada" ? branchScope(user) : undefined;
  return alcance === undefined || alcance === sucursalId
    ? { sucursalId }
    : { estado: 404 };
}

export async function leerArchivo(request: Request) {
  const declarado = formatosAdjunto.find(
    (tipo) => tipo === request.headers.get("content-type"),
  );
  if (!declarado || !request.body)
    return { estado: 415, error: "Usa un archivo PDF, JPG o PNG." } as const;
  const grande = { estado: 413, error: "El archivo supera los 5 MB." } as const;
  if (Number(request.headers.get("content-length")) > limiteAdjunto)
    return grande;
  const partes: Uint8Array[] = [];
  let tamano = 0;
  const lector = request.body.getReader();
  while (true) {
    const { value, done } = await lector.read();
    if (done) break;
    tamano += value.byteLength;
    if (tamano > limiteAdjunto) {
      await lector.cancel();
      return grande;
    }
    partes.push(value);
  }
  const contenido = Buffer.concat(partes, tamano);
  const firmas = {
    "application/pdf": Buffer.from("%PDF-"),
    "image/jpeg": Buffer.from([255, 216, 255]),
    "image/png": Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  };
  if (
    !contenido.subarray(0, firmas[declarado].length).equals(firmas[declarado])
  )
    return {
      estado: 415,
      error: "El contenido del archivo no coincide con su formato.",
    } as const;
  return { contenido: new Uint8Array(contenido), tamano, mime: declarado };
}
