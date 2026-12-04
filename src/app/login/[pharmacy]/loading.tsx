import Image from "next/image";
import { Skeleton } from "@/components/ui/skeleton";
import styles from "../_components/login-card.module.css";

export default function LoginLoading() {
  return (
    <main className={styles.page}>
      <section
        className={styles.card}
        role="status"
        aria-label="Cargando inicio de sesión"
      >
        <div className={styles.brand}>
          <Image
            src="/inacap.svg"
            alt="INACAP"
            width={567}
            height={153}
            className={styles.logo}
          />
        </div>
        <div className={styles.pharmacy}>
          <Skeleton style={{ width: "55%" }} />
        </div>
        <div className={styles.form}>
          <Skeleton style={{ width: "70%", marginBottom: 36 }} />
          <Skeleton style={{ height: 38, marginBottom: 10 }} />
          <Skeleton style={{ height: 40, marginBottom: 10 }} />
          <Skeleton style={{ width: "45%", marginBottom: 20 }} />
          <Skeleton style={{ height: 42 }} />
        </div>
        <Skeleton style={{ width: "48%", marginTop: 24 }} />
      </section>
    </main>
  );
}
