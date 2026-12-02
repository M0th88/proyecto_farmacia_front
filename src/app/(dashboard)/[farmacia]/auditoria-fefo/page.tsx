import { redirect } from "next/navigation";
import { Suspense } from "react";
import { requirePharmacySection } from "@/lib/auth/pharmacy-permissions";
import {
  type PharmacyParams,
  resolvePharmacy,
} from "@/lib/auth/pharmacy-scope";
import { canOperate } from "@/lib/fefo";
import {
  branchAssignmentMessage,
  branchScope,
} from "@/lib/private/branch-access";
import { EmptyPrivateSection } from "../_components/empty-private-section";
import { SinPermiso } from "../_components/solo-asistencial";
import { AuditoriaFefo } from "./_components/auditoria-fefo";
import { AuditoriaFefoLoading } from "./_components/auditoria-fefo-loading";

export const instant = false;

async function Content({ params }: PharmacyParams) {
  const pharmacy = await resolvePharmacy(params);
  const user = await requirePharmacySection(pharmacy, "/auditoria-fefo");
  if (pharmacy === "asistencial")
    return <EmptyPrivateSection params={params} title="Auditoría FEFO" />;

  if (!canOperate(user, "inventario")) redirect("/privada/sin-acceso");
  if (branchScope(user) === 0)
    return <SinPermiso texto={branchAssignmentMessage} />;
  return <AuditoriaFefo />;
}

export default function Page({ params }: PharmacyParams) {
  return (
    <Suspense fallback={<AuditoriaFefoLoading />}>
      <Content params={params} />
    </Suspense>
  );
}
