"use client";

import { CircleHelp } from "lucide-react";
import dynamic from "next/dynamic";
import { useState } from "react";
import { type ModuloConAyuda, titulosAyuda } from "@/lib/private/titulos-ayuda";
import styles from "./ayuda-modulo.module.css";
import { usePharmacy } from "./pharmacy-provider";
import { Modal } from "./ui/modal";

const ContenidoAyudaModulo = dynamic(
  () =>
    import("./contenido-ayuda-modulo").then((mod) => mod.ContenidoAyudaModulo),
  { loading: () => <p role="status">Cargando ayuda…</p> },
);

export function AyudaModulo({ modulo }: { modulo: ModuloConAyuda }) {
  const farmacia = usePharmacy();
  const [abierto, setAbierto] = useState(false);
  if (farmacia !== "privada") return null;

  const titulo = titulosAyuda[modulo];
  return (
    <Modal
      open={abierto}
      onOpenChange={setAbierto}
      title={`Cómo usar ${titulo}`}
      description="Guía de uso, campos y conceptos de este módulo."
      className={styles.modal}
      trigger={
        <button
          type="button"
          className={styles.trigger}
          aria-label={`Ayuda de ${titulo}`}
          title={`Cómo funciona ${titulo}`}
        >
          <CircleHelp size={20} aria-hidden="true" />
        </button>
      }
    >
      <ContenidoAyudaModulo modulo={modulo} />
    </Modal>
  );
}
