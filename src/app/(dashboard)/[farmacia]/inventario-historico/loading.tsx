import {
  LoadingMetrics,
  LoadingPanel,
  SectionLoading,
} from "@/components/section-loading";
import { TableSkeleton } from "@/components/table-skeleton";
import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <SectionLoading title="Inventario Histórico">
      <LoadingMetrics
        labels={[
          "Unidades ingresadas",
          "Unidades despachadas",
          "Ajustes",
          "Movimientos del período",
        ]}
      />
      <LoadingPanel>
        <Skeleton
          style={{ width: "min(320px, 100%)", height: 38, marginBottom: 16 }}
        />
        <TableSkeleton
          headers={[
            "Fecha",
            "Movimiento",
            "Producto · lote",
            "Unidades",
            "Motivo",
          ]}
          rows={5}
        />
      </LoadingPanel>
    </SectionLoading>
  );
}
