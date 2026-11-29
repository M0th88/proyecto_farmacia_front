import { Suspense } from "react";
import {
  ConfiguracionAlmacen,
  ConfiguracionAlmacenLoading,
  type VistaAlmacen,
} from "@/components/configuracion-almacen";
import { requirePharmacySection } from "@/lib/auth/pharmacy-permissions";
import {
  type PharmacyParams,
  resolvePharmacy,
} from "@/lib/auth/pharmacy-scope";
import { EmptyPrivateSection } from "./empty-private-section";

type Props = PharmacyParams & { vista: VistaAlmacen };

async function Contenido({ params, vista }: Props) {
  const farmacia = await resolvePharmacy(params);
  await requirePharmacySection(
    farmacia,
    vista === "Sucursales" ? "/sucursales" : "/ubicaciones",
  );
  if (farmacia === "asistencial")
    return <EmptyPrivateSection params={params} title={vista} />;
  return <ConfiguracionAlmacen vista={vista} />;
}

export function ConfiguracionAlmacenPage(props: Props) {
  return (
    <Suspense fallback={<ConfiguracionAlmacenLoading vista={props.vista} />}>
      <Contenido {...props} />
    </Suspense>
  );
}
