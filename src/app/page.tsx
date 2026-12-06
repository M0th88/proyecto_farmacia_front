import { ArrowRight, Hospital, Pill } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import styles from "./page.module.css";

export default function Home() {
  return (
    <main className={styles.entry}>
      <header className={styles.header}>
        <Image
          className={styles.logo}
          src="/inacap.svg"
          alt="INACAP"
          width={567}
          height={153}
          loading="eager"
        />
        <span className={styles.systemName}>Sistema de farmacia</span>
      </header>
      <section className={styles.content} aria-labelledby="entry-title">
        <div className={styles.intro}>
          <span className={styles.eyebrow}>
            Bienvenido a tu espacio de trabajo
          </span>
          <h1 id="entry-title">Selecciona tu farmacia</h1>
          <p>Elige el acceso que corresponde a tu cuenta.</p>
        </div>
        <nav className={styles.options} aria-label="Seleccionar farmacia">
          <Link
            href="/login/privada"
            className={styles.card}
            aria-labelledby="private-action"
            aria-describedby="private-description"
          >
            <div className={styles.cardTop}>
              <span className={styles.icon}>
                <Pill size={28} strokeWidth={1.6} aria-hidden="true" />
              </span>
            </div>
            <div className={styles.cardBody}>
              <span className={styles.category}>Operación comercial</span>
              <h2>Farmacia Privada</h2>
              <p id="private-description">
                Realiza ventas al público y administra el abastecimiento del
                local.
              </p>
              <ul className={styles.tools} aria-label="Funciones principales">
                <li>Caja del día</li>
                <li>Compras</li>
                <li>Stock y lotes</li>
              </ul>
            </div>
            <span className={styles.cardAction} id="private-action">
              Ingresar a Farmacia Privada
              <ArrowRight size={19} aria-hidden="true" />
            </span>
          </Link>
          <Link
            href="/login/asistencial"
            className={styles.card}
            aria-labelledby="assistance-action"
            aria-describedby="assistance-description"
          >
            <div className={styles.cardTop}>
              <span className={styles.icon}>
                <Hospital size={28} strokeWidth={1.6} aria-hidden="true" />
              </span>
            </div>
            <div className={styles.cardBody}>
              <span className={styles.category}>Atención a pacientes</span>
              <h2>Farmacia Asistencial</h2>
              <p id="assistance-description">
                Dispensa medicamentos según las recetas y programas de salud de
                cada paciente.
              </p>
              <ul className={styles.tools} aria-label="Funciones principales">
                <li>Dispensación</li>
                <li>Pacientes</li>
                <li>Remesas</li>
              </ul>
            </div>
            <span className={styles.cardAction} id="assistance-action">
              Ingresar a Farmacia Asistencial
              <ArrowRight size={19} aria-hidden="true" />
            </span>
          </Link>
        </nav>
        <p className={styles.hint}>
          Ingresa con las credenciales de la farmacia que elegiste.
        </p>
      </section>
      <footer className={styles.footer}>
        <span>INACAP</span>
        <span>Sistema de gestión de farmacia</span>
      </footer>
    </main>
  );
}
