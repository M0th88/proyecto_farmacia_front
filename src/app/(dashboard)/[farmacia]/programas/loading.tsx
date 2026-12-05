import {
  LoadingMetrics,
  LoadingPanel,
  SectionLoading,
} from "@/components/section-loading";
import { TableSkeleton } from "@/components/table-skeleton";

export default function Loading() {
  return (
    <SectionLoading title="Programas de Salud">
      <LoadingMetrics
        labels={[
          "Programas activos",
          "Inscripciones vigentes",
          "Entregas registradas",
          "Medicamentos cubiertos",
        ]}
      />
      <LoadingPanel>
        <TableSkeleton
          headers={["Medicamento", "Cuota mensual por paciente"]}
          rows={4}
        />
      </LoadingPanel>
    </SectionLoading>
  );
}
