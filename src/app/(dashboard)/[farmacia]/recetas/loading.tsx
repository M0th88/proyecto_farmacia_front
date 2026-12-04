import {
  LoadingMetrics,
  LoadingPanel,
  SectionLoading,
} from "@/components/section-loading";
import { TableSkeleton } from "@/components/table-skeleton";
import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <SectionLoading title="Recetas">
      <LoadingMetrics
        labels={["Simples", "Retenidas", "Cheque", "Total registradas"]}
      />
      <LoadingPanel>
        <Skeleton
          style={{ width: "min(320px, 100%)", height: 38, marginBottom: 16 }}
        />
        <TableSkeleton
          headers={[
            "Registro",
            "Tipo",
            "Documento y revisión",
            "Paciente",
            "Médico",
            "Emisión",
            "Vigencia",
            "Presentaciones y saldo",
            "Ventas",
          ]}
          rows={5}
        />
      </LoadingPanel>
    </SectionLoading>
  );
}
