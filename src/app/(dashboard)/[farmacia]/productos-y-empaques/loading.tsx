import styles from "@/components/admin-table.module.css";
import { AyudaModulo } from "@/components/ayuda-modulo";
import { TableSkeleton } from "@/components/table-skeleton";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

export default function ProductsLoading() {
  return (
    <section className={styles.page}>
      <h1 className={styles.title}>
        Productos y Empaques
        <AyudaModulo modulo="productos-y-empaques" />
      </h1>
      <div className="pos-metrics">
        {[
          "Productos",
          "Sin precio",
          "Sin código de barras",
          "Sin clasificar",
        ].map((label) => (
          <div key={label}>
            <small>{label}</small>
            <Skeleton style={{ height: 32, marginTop: 9 }} />
          </div>
        ))}
      </div>
      <div className={styles.skeletonToolbar}>
        <div className={styles.skeletonSearch}>
          <span>Filtrar</span>
          <Skeleton style={{ height: 36 }} />
        </div>
        <div className={styles.skeletonActions}>
          <Button variant="outline" disabled>
            <Barcode size={18} aria-hidden="true" />
            Generador de etiquetas
          </Button>
          <Button disabled>Añadir productos +</Button>
        </div>
      </div>
      <TableSkeleton
        headers={[
          "Estado",
          "ID",
          "Producto",
          "Código de barras",
          "Código de catálogo",
          "Categoría",
          "Principio activo",
          "Concentración",
          "Forma farmacéutica",
          "Condición de venta",
          "Precio venta",
          "Código ATC",
          "Fuente del catálogo",
          "Acciones",
        ]}
      />
    </section>
  );
}

import { Barcode } from "lucide-react";
