import { Suspense } from "react";
import { requirePharmacySection } from "@/lib/auth/pharmacy-permissions";
import {
  type PharmacyParams,
  resolvePharmacy,
} from "@/lib/auth/pharmacy-scope";
import { panelDay } from "@/lib/dashboard-summary";
import { pharmacyDb } from "@/lib/db/pharmacy-db";
import { branchScope } from "@/lib/private/branch-access";
import { dashboardSnapshot } from "@/lib/private/dashboard";
import { roleHasPermission } from "@/lib/private/permissions";
import { stockDate, stockExpiry } from "@/lib/private/stock-dates";
import { Dashboard } from "./_components/dashboard";
import PanelLoading from "./loading";
export const instant = false;
async function PanelContent({ params }: PharmacyParams) {
  const pharmacy = await resolvePharmacy(params);
  const user = await requirePharmacySection(pharmacy, "/panel");
  const db = pharmacy === "asistencial" ? pharmacyDb(pharmacy) : undefined;
  const sucursalId = pharmacy === "privada" ? branchScope(user) : undefined;
  const access = {
    sales: pharmacy === "privada" && roleHasPermission(user.rol, "ventas"),
    inventory: roleHasPermission(user.rol, "inventario"),
  };
  const canSeeDispensations =
    roleHasPermission(user.rol, "pos") ||
    roleHasPermission(user.rol, "indicadores");
  const now = new Date();
  const where = {
    creadaEn: {
      gte: new Date(stockExpiry(panelDay(stockDate(now), -14)).getTime() + 1),
      lte: now,
    },
  };
  const [data, count, units] = await Promise.all([
    dashboardSnapshot(
      db,
      access,
      sucursalId === undefined ? undefined : { sucursalId },
    ),
    db && canSeeDispensations
      ? db.dispensacion.count({ where: { ...where, detalles: { some: {} } } })
      : null,
    db && canSeeDispensations
      ? db.dispensacionDetalle.aggregate({
          where: { dispensacion: where },
          _sum: { cantidad: true, cantidadCorregida: true },
        })
      : null,
  ]);
  return (
    <Dashboard
      data={data}
      access={access}
      dispensaciones={
        count === null
          ? null
          : {
              count,
              units:
                (units?._sum.cantidad ?? 0) -
                (units?._sum.cantidadCorregida ?? 0),
            }
      }
      canOpenCatalog={roleHasPermission(user.rol, "catalogo")}
    />
  );
}
export default function PanelPage({ params }: PharmacyParams) {
  return (
    <Suspense fallback={<PanelLoading />}>
      <PanelContent params={params} />
    </Suspense>
  );
}
