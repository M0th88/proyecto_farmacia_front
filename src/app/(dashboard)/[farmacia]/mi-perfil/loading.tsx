import styles from "@/components/admin-table.module.css";
import { AyudaModulo } from "@/components/ayuda-modulo";
import { LoadingLines } from "@/components/section-loading";
import { Skeleton } from "@/components/ui/skeleton";
import profileStyles from "./mi-perfil.module.css";

export default function ProfileLoading() {
  return (
    <section
      className={`${styles.page} ${profileStyles.page}`}
      role="status"
      aria-label="Cargando mi perfil"
    >
      <h1 className={styles.title}>
        Mi perfil
        <AyudaModulo modulo="mi-perfil" />
      </h1>
      <div className={`${styles.card} ${profileStyles.card}`}>
        <div className={profileStyles.photoSection}>
          <Skeleton
            style={{
              width: 112,
              height: 112,
              borderRadius: "50%",
              flexShrink: 0,
            }}
          />
          <Skeleton style={{ width: "min(220px, 100%)", height: 38 }} />
        </div>
        <div className={profileStyles.details}>
          <LoadingLines />
          <LoadingLines />
        </div>
        <Skeleton style={{ width: "min(200px, 100%)", height: 38 }} />
      </div>
    </section>
  );
}
