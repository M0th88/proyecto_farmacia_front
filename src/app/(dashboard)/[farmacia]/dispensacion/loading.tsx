import { LoadingPanel, SectionLoading } from "@/components/section-loading";
import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <SectionLoading title="Dispensación">
      <LoadingPanel>
        <Skeleton style={{ width: 120, marginBottom: 8 }} />
        <Skeleton style={{ height: 40 }} />
      </LoadingPanel>
    </SectionLoading>
  );
}
