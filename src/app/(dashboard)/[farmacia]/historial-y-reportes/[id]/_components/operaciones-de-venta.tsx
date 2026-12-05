import Link from "next/link";
export function OperacionesDeVenta({ ventaId }: { ventaId: number }) {
  return (
    <section className="pos-panel pos-operaciones">
      <h2>Devoluciones de clientes</h2>
      <p>
        Registra una devolución parcial o total, consulta el reembolso y sigue
        la revisión de los productos. La venta original se conserva.
      </p>
      <Link href={`/privada/devoluciones-de-clientes?venta=${ventaId}`}>
        Gestionar devolución de esta venta
      </Link>
    </section>
  );
}
