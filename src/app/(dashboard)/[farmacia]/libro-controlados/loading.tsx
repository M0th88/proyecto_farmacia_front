import {
  LoadingMetrics,
  LoadingPanel,
  SectionLoading,
} from "@/components/section-loading";
import { TableSkeleton } from "@/components/table-skeleton";

export default function Loading() {
  return (
    <SectionLoading title="Libro de Controlados">
      <LoadingMetrics
        labels={[
          "Medicamentos controlados",
          "Descuadres libro vs. stock",
          "Registros sin firmar",
          "Libros sin abrir",
        ]}
      />
      <LoadingPanel title="Resumen por medicamento">
        <TableSkeleton
          headers={[
            "Medicamento",
            "Clase",
            "Saldo libro",
            "Stock físico",
            "Diferencia",
            "Sin firmar",
            "Acciones",
          ]}
          rows={4}
        />
      </LoadingPanel>
      <LoadingPanel title="Registros">
        <TableSkeleton
          headers={[
            "N°",
            "Fecha",
            "Medicamento",
            "Tipo",
            "Cantidad",
            "Saldo",
            "Detalle / receta",
            "Registró",
            "Firma Q.F.",
          ]}
          rows={4}
        />
      </LoadingPanel>
    </SectionLoading>
  );
}
