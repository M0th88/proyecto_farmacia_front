import { Suspense } from "react";
import { requirePharmacySection } from "@/lib/auth/pharmacy-permissions";
import {
  type PharmacyParams,
  resolvePharmacy,
} from "@/lib/auth/pharmacy-scope";
import type { VistaInventario } from "@/lib/types/cuarentena";
import { InventarioCuarentena } from "./inventario-cuarentena";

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
    fallback: React.ReactNode;
  },
) {
  return (
    <Suspense fallback={props.fallback}>
      <Contenido {...props} />
    </Suspense>
  );
}
