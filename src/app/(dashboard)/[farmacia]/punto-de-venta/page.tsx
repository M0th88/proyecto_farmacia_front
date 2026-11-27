import { requirePharmacySection } from "@/lib/auth/pharmacy-permissions";
import {
  type PharmacyParams,
  resolvePharmacy,
} from "@/lib/auth/pharmacy-scope";
import { rolePermissions } from "@/lib/private/permissions";
import { PuntoDeVenta } from "./_components/punto-de-venta";

import { PuntoDeVentaPrivada } from "./_components/punto-de-venta-privada";

export const instant = false;

export default async function PuntoDeVentaPage({ params }: PharmacyParams) {
  const pharmacy = await resolvePharmacy(params);
  const user = await requirePharmacySection(pharmacy, "/punto-de-venta");
  const permissions = rolePermissions(user.rol);
  return pharmacy === "privada" ? (
    <PuntoDeVentaPrivada permissions={permissions} />
  ) : (
    <PuntoDeVenta permissions={permissions} />
  );
}
