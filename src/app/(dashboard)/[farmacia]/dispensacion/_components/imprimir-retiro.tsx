"use client";

import { Printer } from "lucide-react";
import styles from "./comprobante-retiro.module.css";

export function ImprimirRetiro() {
  return (
    <button
      type="button"
      className={styles.print}
      onClick={() => window.print()}
    >
      <Printer size={17} aria-hidden="true" />
      Imprimir o guardar como PDF
    </button>
  );
}
