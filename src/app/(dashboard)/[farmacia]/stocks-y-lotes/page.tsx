import { dehydrate, HydrationBoundary } from "@tanstack/react-query";
import { Suspense } from "react";
import { requirePharmacySection } from "@/lib/auth/pharmacy-permissions";
import {
  type PharmacyParams,
  resolvePharmacy,
} from "@/lib/auth/pharmacy-scope";
import { pharmacyDb } from "@/lib/db/pharmacy-db";
import {
  branchAssignmentMessage,
  branchScope,
} from "@/lib/private/branch-access";
import {
  paginateStock,
  stockListSchema,
  stockSnapshot,
} from "@/lib/private/stock";
import { getQueryClient } from "@/lib/query-client";
import { SinPermiso } from "../_components/solo-asistencial";
import { StockTable } from "./_components/stock-table";
import { stockQueryKey } from "./actions";
import StockLoading from "./loading";

export const instant = false;
async function StockContent({ params }: PharmacyParams) {
  const pharmacy = await resolvePharmacy(params);
  const user = await requirePharmacySection(pharmacy, "/stocks-y-lotes");
  const sucursalId = pharmacy === "privada" ? branchScope(user) : undefined;
  if (sucursalId === 0) return <SinPermiso texto={branchAssignmentMessage} />;
  const snapshot = await stockSnapshot(
    pharmacy === "asistencial" ? pharmacyDb(pharmacy) : undefined,
    sucursalId,
  );
  const queryClient = getQueryClient();
  queryClient.setQueryData([...stockQueryKey, user.id, "", []], {
    pages: [
      {
        ...paginateStock(snapshot.rows, stockListSchema.parse({})),
        metrics: snapshot.metrics,
      },
    ],
    pageParams: [0],
  });
  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <StockTable currentUserId={user.id} initialMetrics={snapshot.metrics} />
    </HydrationBoundary>
  );
}
export default function StockLotesPage({ params }: PharmacyParams) {
  return (
    <Suspense fallback={<StockLoading />}>
      <StockContent params={params} />
    </Suspense>
  );
}
