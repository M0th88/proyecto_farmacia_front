import { dehydrate, HydrationBoundary } from "@tanstack/react-query";
import { requirePharmacySection } from "@/lib/auth/pharmacy-permissions";
import {
  type PharmacyParams,
  resolvePharmacy,
} from "@/lib/auth/pharmacy-scope";
import { pharmacyDb } from "@/lib/db/pharmacy-db";
import { roleHasPermission } from "@/lib/private/permissions";
import {
  paginateProducts,
  productListSchema,
  productSnapshot,
} from "@/lib/private/products";
import { getQueryClient } from "@/lib/query-client";
import { productsQueryKey } from "../actions";
import { ProductsTable } from "./products-table";

export async function ProductsContent({
  params,
  otros = false,
}: PharmacyParams & { otros?: boolean }) {
  const pharmacy = await resolvePharmacy(params);
  const user = await requirePharmacySection(
    pharmacy,
    otros ? "/otros-productos" : "/productos-y-empaques",
  );

  const snapshot = await productSnapshot(pharmacyDb(pharmacy), otros);
  const client = getQueryClient();
  const queryKey = otros
    ? [...productsQueryKey, "otros", pharmacy, user.id]
    : [...productsQueryKey, user.id];
  client.setQueryData([...queryKey, "", []], {
    pages: [
      {
        ...paginateProducts(snapshot.rows, productListSchema.parse({})),
        metrics: snapshot.metrics,
      },
    ],
    pageParams: [0],
  });
  return (
    <HydrationBoundary state={dehydrate(client)}>
      <ProductsTable
        currentUserId={user.id}
        isAdmin={user.rol.nombre === "Administrador"}
        initialMetrics={snapshot.metrics}
        otros={otros}
        canManageProducts={roleHasPermission(user.rol, "catalogo")}
      />
    </HydrationBoundary>
  );
}
