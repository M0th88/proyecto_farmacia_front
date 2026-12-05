import { LoadingPanel, SectionLoading } from "@/components/section-loading";

export default function Loading() {
  return (
    <SectionLoading title="Auditoría de accesos">
      <LoadingPanel title="Actividad reciente" />
    </SectionLoading>
  );
}
