import { notFound } from "next/navigation";
import { requirePharmacySection } from "@/lib/auth/pharmacy-permissions";
import {
  type PharmacyParams,
  resolvePharmacy,
} from "@/lib/auth/pharmacy-scope";
import {
  branchAssignmentMessage,
  branchScope,
} from "@/lib/private/branch-access";
import { rolePermissions } from "@/lib/private/permissions";
import { SinPermiso } from "../_components/solo-asistencial";
import { PuntoDeVentaPrivada } from "./_components/punto-de-venta-privada";

export const instant = false;

export default async function PuntoDeVentaPage({ params }: PharmacyParams) {
  const pharmacy = await resolvePharmacy(params);
  if (pharmacy !== "privada") notFound();
  const user = await requirePharmacySection(pharmacy, "/punto-de-venta");
  if (branchScope(user) === 0)
    return <SinPermiso texto={branchAssignmentMessage} />;
  return <PuntoDeVentaPrivada permissions={rolePermissions(user.rol)} />;
}
