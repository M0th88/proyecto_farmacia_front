import { TableSkeleton } from "@/components/table-skeleton";
export default function Loading() {
  return (
    <section className="pos-shell">
      <h1>Devoluciones de clientes</h1>
      <TableSkeleton
        headers={["Producto", "Lote", "Disponible para devolver", "Cantidad"]}
      />
    </section>
  );
}
