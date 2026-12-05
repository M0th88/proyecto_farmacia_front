import {
  LoadingMetrics,
  LoadingPanel,
  SectionLoading,
} from "@/components/section-loading";

export default function Loading() {
  return (
    <SectionLoading title="Convenios">
      <LoadingMetrics
        labels={[
          "Convenios activos",
          "Clientes afiliados",
          "Mayor descuento",
          "Inactivos",
        ]}
      />
      <div className="pos-grid">
        <LoadingPanel title="Descuentos configurados" />
        <LoadingPanel title="Clientes con convenio" />
      </div>
    </SectionLoading>
  );
}
