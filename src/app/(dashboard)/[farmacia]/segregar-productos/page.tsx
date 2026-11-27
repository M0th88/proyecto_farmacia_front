import { Suspense } from "react";
import { requirePharmacySection } from "@/lib/auth/pharmacy-permissions";
import {
  type PharmacyParams,
  resolvePharmacy,
} from "@/lib/auth/pharmacy-scope";
import { SegregarProductosTable } from "./_components/segregar-productos-table";
import Loading from "./loading";

export const instant = false;

async function Contenido({ params }: PharmacyParams) {
  const farmacia = await resolvePharmacy(params);
  await requirePharmacySection(farmacia, "/segregar-productos");
  return <SegregarProductosTable />;
}

export default function Page(props: PharmacyParams) {
  return (
    <Suspense fallback={<Loading />}>
      <Contenido {...props} />
    </Suspense>
  );
}
