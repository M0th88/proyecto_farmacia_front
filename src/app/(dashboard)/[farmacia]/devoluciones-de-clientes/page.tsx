import { requirePharmacySection } from "@/lib/auth/pharmacy-permissions";
import {
  type PharmacyParams,
  resolvePharmacy,
} from "@/lib/auth/pharmacy-scope";
import { canOperate } from "@/lib/fefo";
import { SinPermiso } from "../_components/solo-asistencial";
import { DevolucionesClientes } from "./_components/devoluciones-clientes";

export const instant = false;
export default async function DevolucionesClientesPage({
  params,
  searchParams,
}: PharmacyParams & { searchParams: Promise<{ venta?: string }> }) {
  const farmacia = await resolvePharmacy(params);
  if (farmacia !== "privada")
    return <SinPermiso texto="Esta sección corresponde a Farmacia Privada." />;
  const user = await requirePharmacySection(
    farmacia,
    "/devoluciones-de-clientes",
  );
  const numero = Number((await searchParams).venta);
  return (
    <DevolucionesClientes
      ventaInicial={Number.isInteger(numero) && numero > 0 ? numero : undefined}
      puedeDevolver={canOperate(user, "devoluciones")}
      puedeCaja={canOperate(user, "caja")}
    />
  );
}
