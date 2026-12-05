"use client";

import { ayudaModulos, type ModuloConAyuda } from "@/lib/private/ayuda-modulos";
import styles from "./ayuda-modulo.module.css";

export function ContenidoAyudaModulo({ modulo }: { modulo: ModuloConAyuda }) {
  const ayuda = ayudaModulos[modulo];
  return (
    <>
      <p className={styles.intro}>{ayuda.descripcion}</p>
      <div className={styles.content}>
        <section aria-label="Cómo usar el módulo">
          <h3>Cómo se usa</h3>
          <ol>
            {ayuda.pasos.map((paso) => (
              <li key={paso}>{paso}</li>
            ))}
          </ol>
        </section>
        <section aria-label="Campos y conceptos del módulo">
          <h3>Qué debes saber</h3>
          <dl>
            {ayuda.detalles.map((detalle) => (
              <div key={detalle.titulo}>
                <dt>{detalle.titulo}</dt>
                <dd>{detalle.texto}</dd>
              </div>
            ))}
          </dl>
        </section>
        <p className={styles.note}>
          Las acciones disponibles dependen de los permisos de tu cuenta.
        </p>
      </div>
    </>
  );
}
