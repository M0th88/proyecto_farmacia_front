import {
  LoadingMetrics,
  LoadingPanel,
  SectionLoading,
} from "@/components/section-loading";
import { TableSkeleton } from "@/components/table-skeleton";
import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <SectionLoading title="Devoluciones a Proveedor">
      <LoadingMetrics
        labels={[
          "Esperando nota de crédito",
          "Unidades por devolver en stock",
          "Notas de crédito recibidas",
          "Devoluciones",
        ]}
      />
      <LoadingPanel>
        <Skeleton
          style={{ width: "min(320px, 100%)", height: 38, marginBottom: 16 }}
        />
        <TableSkeleton
          headers={[
            "Devolución",
            "Proveedor",
            "Productos",
            "Motivo",
            "Nota de crédito",
            "Acciones",
          ]}
          rows={5}
        />
      </LoadingPanel>
    </SectionLoading>
  );
}
