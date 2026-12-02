import { redirect } from "next/navigation";
import { pharmacies } from "@/lib/auth/pharmacies";
import {
  type PharmacyParams,
  resolvePharmacy,
} from "@/lib/auth/pharmacy-scope";
import { requirePharmacyUser } from "@/lib/auth/session";
import { PRIVATE_SECTIONS, roleHasPermission } from "@/lib/private/permissions";

export default async function FarmaciaPage({ params }: PharmacyParams) {
  const pharmacy = await resolvePharmacy(params);
  const user = await requirePharmacyUser(pharmacy);
  const firstSection = PRIVATE_SECTIONS.find(({ key }) =>
    roleHasPermission(user.rol, key),
  );
  if (firstSection?.key === "pos")
    redirect(pharmacies[pharmacy].operation.href);
  const path = firstSection?.href ?? "/sin-acceso";
  redirect(`/${pharmacy}${path}`);
}
