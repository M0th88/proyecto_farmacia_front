import { LoadingPanel, SectionLoading } from "@/components/section-loading";

export default function Loading() {
  return (
    <SectionLoading title="Farmacovigilancia">
      <LoadingPanel title="Sospechas de RAM" />
    </SectionLoading>
  );
}
