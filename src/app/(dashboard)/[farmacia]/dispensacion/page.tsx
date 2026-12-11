import { fichaPaciente } from "@/lib/asistencial/dispensacion";
import { recetasPaciente } from "@/lib/asistencial/recetas";
import { registrarEvento } from "@/lib/auditoria/eventos";
import {
  type PharmacyParams,
  resolvePharmacy,
} from "@/lib/auth/pharmacy-scope";
import { requirePharmacyUser } from "@/lib/auth/session";
import { prismaAsistencial } from "@/lib/db/prisma-asistencial";
import { canOperate } from "@/lib/fefo";
import { rutSchema } from "@/lib/validation/dispensacion";
import { SinPermiso, SoloAsistencial } from "../_components/solo-asistencial";
import { Dispensacion } from "./_components/dispensacion";

export const instant = false;

export default async function DispensacionPage({
  params,
  searchParams,
}: PharmacyParams & { searchParams: Promise<{ rut?: string }> }) {
  const pharmacy = await resolvePharmacy(params);
  const user = await requirePharmacyUser(pharmacy);
  if (pharmacy !== "asistencial")
    return <SoloAsistencial titulo="Dispensación" />;
  if (!canOperate(user, "pos"))
    return <SinPermiso texto="Tu rol no puede registrar dispensaciones." />;
  const { rut } = await searchParams;
  const valido = rutSchema("RUT").safeParse(rut ?? "");
  const [ficha, recetas] = valido.success
    ? await Promise.all([
        fichaPaciente(valido.data),
        recetasPaciente(valido.data),
      ])
    : [null, []];
  if (ficha)
    await registrarEvento(prismaAsistencial, "asistencial", user.id, {
      accion: "CONSULTAR",
      entidad: "PACIENTE",
      entidadId: ficha.id,
      motivo: "FICHA",
    });
  return (
    <Dispensacion
      fichaInicial={ficha}
      recetasIniciales={recetas}
      puedeControlar={canOperate(user, "controlados_firmar")}
    />
  );
}
