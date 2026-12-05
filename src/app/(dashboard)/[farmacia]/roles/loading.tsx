import styles from "@/components/admin-table.module.css";
import { AyudaModulo } from "@/components/ayuda-modulo";
import { TableSkeleton } from "@/components/table-skeleton";

export default function RolesLoading() {
  return (
    <section className={styles.page}>
      <h1 className={styles.title}>
        Roles
        <AyudaModulo modulo="roles" />
      </h1>
      <TableSkeleton
        headers={[
          "ID",
          "Rol",
          "Descripción",
          "Vistas permitidas",
          "Usuarios",
          "Acciones",
        ]}
      />
    </section>
  );
}
