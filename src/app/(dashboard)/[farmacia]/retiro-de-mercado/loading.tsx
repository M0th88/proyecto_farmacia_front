import {
  LoadingMetrics,
  LoadingPanel,
  SectionLoading,
} from "@/components/section-loading";
import { TableSkeleton } from "@/components/table-skeleton";
import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <SectionLoading title="Retiro de Mercado">
      <LoadingMetrics
        labels={[
          "Alertas activas",
          "Unidades retenidas",
          "Lotes bloqueados",
          "Alertas cerradas",
        ]}
      />
      <LoadingPanel>
        <Skeleton
          style={{ width: "min(320px, 100%)", height: 38, marginBottom: 16 }}
        />
        <TableSkeleton
          headers={[
            "Alerta",
            "Producto · lotes",
            "Existencias retenidas",
            "Estado",
            "Acciones",
          ]}
          rows={5}
        />
      </LoadingPanel>
    </SectionLoading>
  );
}
