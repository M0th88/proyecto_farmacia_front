import { LoadingPanel, SectionLoading } from "@/components/section-loading";
import { TableSkeleton } from "@/components/table-skeleton";
import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <SectionLoading title="Pacientes">
      <LoadingPanel>
        <Skeleton
          style={{ width: "min(320px, 100%)", height: 38, marginBottom: 16 }}
        />
        <TableSkeleton
          headers={[
            "Paciente",
            "Previsión",
            "Programas",
            "Entregas",
            "Acciones",
          ]}
          rows={5}
        />
      </LoadingPanel>
    </SectionLoading>
  );
}
