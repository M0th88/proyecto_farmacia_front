import { LoadingPanel, SectionLoading } from "@/components/section-loading";
import { TableSkeleton } from "@/components/table-skeleton";
import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <SectionLoading title="Remesas CENABAST">
      <LoadingPanel title="Recibir remesa">
        <Skeleton
          style={{ width: "min(320px, 100%)", height: 38, marginBottom: 16 }}
        />
        <TableSkeleton
          headers={[
            "Medicamento",
            "Lote",
            "Vencimiento",
            "Cantidad",
            "Ubicación",
            "Quitar",
          ]}
          rows={1}
        />
      </LoadingPanel>
      <LoadingPanel title="Remesas recibidas">
        <TableSkeleton
          headers={["Recibida", "Proveedor · guía", "Lotes", "Unidades"]}
          rows={4}
        />
      </LoadingPanel>
    </SectionLoading>
  );
}
