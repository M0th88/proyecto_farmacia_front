import Link from "next/link";
import { Suspense } from "react";
import { requirePharmacySection } from "@/lib/auth/pharmacy-permissions";
import {
  type PharmacyParams,
  resolvePharmacy,
} from "@/lib/auth/pharmacy-scope";
import {
  branchAssignmentMessage,
  branchScope,
} from "@/lib/private/branch-access";
import { EmptyPrivateSection } from "../_components/empty-private-section";
import { SinPermiso } from "../_components/solo-asistencial";
import {
  ConfiguracionAlmacen,
  ConfiguracionAlmacenLoading,
} from "./_components/configuracion-almacen";
import { descripcionAlmacen } from "./_components/descripcion-almacen";

export const instant = false;

async function Contenido({ params }: PharmacyParams) {
  const farmacia = await resolvePharmacy(params);
  const user = await requirePharmacySection(
    farmacia,
    "/sucursales-y-ubicaciones",
  );
  if (farmacia === "asistencial")
    return (
      <>
        <EmptyPrivateSection
          params={params}
          title="Sucursales y Ubicaciones"
          description={descripcionAlmacen}
          planned={[
            "Configurar las sucursales de Asistencial y asignarles sus bodegas y demás ubicaciones.",
          ]}
        />
        <Link href="/asistencial/cadena-de-frio">
          Registrar ubicaciones y equipos de frío
        </Link>
      </>
    );
  if (branchScope(user) === 0)
    return <SinPermiso texto={branchAssignmentMessage} />;
  return <ConfiguracionAlmacen />;
}

export default function SucursalesYUbicacionesPage(props: PharmacyParams) {
  return (
    <Suspense fallback={<ConfiguracionAlmacenLoading />}>
      <Contenido {...props} />
    </Suspense>
  );
}
