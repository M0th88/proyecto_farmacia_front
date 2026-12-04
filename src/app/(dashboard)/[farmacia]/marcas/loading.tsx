import {
  LoadingMetrics,
  LoadingPanel,
  SectionLoading,
} from "@/components/section-loading";
import { TableSkeleton } from "@/components/table-skeleton";

export default function Loading() {
  return (
    <SectionLoading title="Marcas">
      <LoadingMetrics
        labels={[
          "Marcas activas",
          "Productos con marca",
          "Sin marca",
          "Productos activos",
        ]}
      />
      <div className="pos-grid">
        <LoadingPanel title="Marcas">
          <TableSkeleton
            headers={["Marca", "Productos", "Acciones"]}
            rows={4}
          />
        </LoadingPanel>
        <LoadingPanel title="Asignar marca a productos">
          <TableSkeleton headers={["Producto", "Marca"]} rows={4} />
        </LoadingPanel>
      </div>
    </SectionLoading>
  );
}
