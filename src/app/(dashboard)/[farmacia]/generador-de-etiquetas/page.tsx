import { Suspense } from "react";
import { AyudaModulo } from "@/components/ayuda-modulo";
import { requirePharmacySection } from "@/lib/auth/pharmacy-permissions";
import {
  type PharmacyParams,
  resolvePharmacy,
} from "@/lib/auth/pharmacy-scope";
import { pharmacyDb } from "@/lib/db/pharmacy-db";
import { productLabel } from "@/lib/private/products";
import { EtiquetasLoading } from "./_components/etiquetas-loading";
import { EtiquetasProductos } from "./_components/etiquetas-productos";

export const instant = false;

type Props = PharmacyParams & {
  searchParams: Promise<{ producto?: string | string[] }>;
};

async function ContenidoEtiquetas({ params, searchParams }: Props) {
  const pharmacy = await resolvePharmacy(params);
  const user = await requirePharmacySection(
    pharmacy,
    "/generador-de-etiquetas",
  );

  const { producto } = await searchParams;
  const id = typeof producto === "string" ? Number(producto) : NaN;
  const inicial =
    Number.isInteger(id) && id > 0 && id <= 2_147_483_647
      ? await productLabel(id, pharmacyDb(pharmacy))
      : null;

  return (
    <EtiquetasProductos
      currentUserId={user.id}
      inicial={inicial}
      productoNoDisponible={producto !== undefined && !inicial}
    />
  );
}

export default async function EtiquetasProductosPage({
  params,
  searchParams,
}: Props) {
  return (
    <section className="pos-shell">
      <header className="pos-header">
        <div>
          <h1>
            Generador de etiquetas
            <AyudaModulo modulo="generador-de-etiquetas" />
          </h1>
          <span>
            Asigna códigos internos e imprime etiquetas para venta por unidad.
          </span>
        </div>
      </header>
      <Suspense fallback={<EtiquetasLoading />}>
        <ContenidoEtiquetas params={params} searchParams={searchParams} />
      </Suspense>
    </section>
  );
}
