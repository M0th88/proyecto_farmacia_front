import {
  LoadingMetrics,
  LoadingPanel,
  SectionLoading,
} from "./section-loading";
import { TableSkeleton } from "./table-skeleton";
import { Skeleton } from "./ui/skeleton";

export const cuarentenaMetrics = [
  "Casos abiertos",
  "Unidades retenidas",
  "Liberadas",
  "Retiradas",
] as const;

export const vencidosMetrics = [
  "Existencias vencidas",
  "Unidades por retirar",
  "Ya bloqueadas",
  "Fecha por verificar",
] as const;

export function InventarioCuarentenaTableLoading({
  casos,
}: {
  casos: boolean;
}) {
  return (
    <TableSkeleton
      headers={[
        "Producto · lote",
        "Vencimiento",
        casos ? "Caso" : "Existencias",
        "Acciones",
      ]}
      rows={5}
    />
  );
}

export function InventarioCuarentenaLoading({
  title,
  casos,
}: {
  title: string;
  casos: boolean;
}) {
  return (
    <SectionLoading title={title}>
      <LoadingMetrics labels={casos ? cuarentenaMetrics : vencidosMetrics} />
      <LoadingPanel>
        <Skeleton
          style={{ width: "min(320px, 100%)", height: 38, marginBottom: 16 }}
        />
        <InventarioCuarentenaTableLoading casos={casos} />
      </LoadingPanel>
    </SectionLoading>
  );
}
