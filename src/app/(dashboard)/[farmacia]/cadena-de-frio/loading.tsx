import { Skeleton } from "@/components/ui/skeleton";
import styles from "./_components/cadena-de-frio.module.css";
import { CabeceraFrio, TablaFrio } from "./_components/vista-frio";

export default function Loading() {
  return (
    <section
      className="pos-shell"
      role="status"
      aria-busy="true"
      aria-label="Cargando Cadena de frío"
    >
      <CabeceraFrio />
      <div className={styles.controles} aria-hidden="true">
        <Skeleton style={{ width: 134, height: 38 }} />
        <Skeleton style={{ width: 228, height: 38 }} />
        <Skeleton style={{ width: 164, height: 38 }} />
      </div>
      <div aria-hidden="true">
        <section className="pos-panel">
          <h2>Equipos</h2>
          <div className={styles.cargaPanel}>
            <TablaFrio tipo="equipos" cargando />
          </div>
        </section>
        <section className="pos-panel">
          <h2>Incidentes</h2>
          <div className={styles.cargaPanel}>
            <div className={`${styles.registro} ${styles.lista}`}>
              <Skeleton style={{ width: "min(290px, 80%)" }} />
              <Skeleton style={{ width: "min(405px, 92%)" }} />
              <Skeleton style={{ width: "min(220px, 70%)" }} />
            </div>
          </div>
        </section>
        <section className="pos-panel">
          <h2>Últimas lecturas</h2>
          <div className={styles.cargaPanel}>
            <TablaFrio tipo="lecturas" cargando />
          </div>
        </section>
      </div>
    </section>
  );
}
