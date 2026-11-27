import { Suspense } from "react";
import { requirePharmacySection } from "@/lib/auth/pharmacy-permissions";
import {
  type PharmacyParams,
  resolvePharmacy,
} from "@/lib/auth/pharmacy-scope";
import type { VistaInventario } from "@/lib/types/cuarentena";
import { InventarioCuarentena } from "./inventario-cuarentena";
import { SectionLoading } from "./section-loading";

const sections = {
  SANITARIA: "/cuarentena-sanitaria",
  TRANSITORIA: "/cuarentena-transitoria",
  VENCIDOS: "/productos-vencidos",
} as const;

async function Contenido({
  params,
  vista,
}: PharmacyParams & { vista: Exclude<VistaInventario, "SEGREGAR"> }) {
  const farmacia = await resolvePharmacy(params);
  await requirePharmacySection(farmacia, sections[vista]);
  return <InventarioCuarentena vista={vista} />;
}

export function InventarioCuarentenaPage(
  props: PharmacyParams & {
    vista: Exclude<VistaInventario, "SEGREGAR">;
    titulo: string;
  },
) {
  return (
    <Suspense fallback={<SectionLoading title={props.titulo} />}>
      <Contenido {...props} />
    </Suspense>
  );
}
