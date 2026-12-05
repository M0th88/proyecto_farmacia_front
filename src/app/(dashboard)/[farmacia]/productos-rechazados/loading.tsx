import {
  LoadingMetrics,
  LoadingPanel,
  SectionLoading,
} from "@/components/section-loading";
import { TableSkeleton } from "@/components/table-skeleton";
import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <SectionLoading title="Productos Rechazados">
      <LoadingMetrics
        labels={[
          "Por devolver",
          "Unidades por devolver",
          "Proveedores con rechazos",
          "Ya devueltos",
        ]}
      />
      <LoadingPanel>
        <Skeleton
          style={{ width: "min(320px, 100%)", height: 38, marginBottom: 16 }}
        />
        <TableSkeleton
          headers={[
            "Fecha",
            "Producto",
            "Proveedor",
            "Unidades",
            "Motivo",
            "Estado",
          ]}
          rows={5}
        />
      </LoadingPanel>
    </SectionLoading>
  );
}
