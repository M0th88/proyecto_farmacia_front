"use client";

import { type FormEvent, useState } from "react";
import styles from "@/components/ui/ui.module.css";
import type { Pharmacy } from "@/lib/auth/pharmacies";
import {
  conservacion,
  formatosAdjunto,
  limiteAdjunto,
  type TipoAdjunto,
} from "@/lib/types/auditoria";

type Adjunto = {
  id: string;
  creadoEn: string;
  revisarDesde: string;
  tamano: number;
  mime: string;
};
const fecha = new Intl.DateTimeFormat("es-CL", {
  dateStyle: "short",
  timeZone: "America/Santiago",
});

export function AdjuntosProtegidos({
  farmacia,
  tipo,
  entidadId,
  puedeSubir,
  onSeleccionar,
}: {
  farmacia: Pharmacy;
  tipo: TipoAdjunto;
  entidadId: number;
  puedeSubir: boolean;
  onSeleccionar?: (id: string) => void;
}) {
  const [abierto, setAbierto] = useState(false);
  const [archivos, setArchivos] = useState<Adjunto[]>([]);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  const base = `/api/${farmacia}/adjuntos`;
  const url = `${base}?${new URLSearchParams({ tipo, entidadId: String(entidadId) })}`;

  async function consultar(file?: File) {
    setOcupado(true);
    setError("");
    try {
      const res = await fetch(
        url,
        file
          ? {
              method: "POST",
              headers: { "Content-Type": file.type },
              body: file,
            }
          : { cache: "no-store" },
      );
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.error ?? "No se pudo acceder a los adjuntos.");
      }
      if (file) {
        const adjunto: Adjunto = await res.json();
        setArchivos((anteriores) => [adjunto, ...anteriores]);
      } else setArchivos(await res.json());
      return true;
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "No se pudo acceder a los adjuntos.",
      );
      return false;
    } finally {
      setOcupado(false);
    }
  }

  async function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const archivo = new FormData(form).get("archivo");
    if (!(archivo instanceof File) || !archivo.size) return;
    if (archivo.size > limiteAdjunto) {
      setError("El archivo supera los 5 MB.");
      return;
    }
    if (await consultar(archivo)) form.reset();
  }

  return (
    <div>
      <button
        className={`${styles.button} ${styles.outline}`}
        type="button"
        aria-expanded={abierto}
        disabled={ocupado}
        onClick={() => {
          setAbierto(!abierto);
          setArchivos([]);
          if (!abierto) void consultar();
        }}
      >
        {abierto ? "Cerrar adjuntos" : "Adjuntos protegidos"}
      </button>
      {abierto && (
        <div aria-busy={ocupado}>
          {error && <p role="alert">{error}</p>}
          {!error && !archivos.length && (
            <p>{ocupado ? "Cargando adjuntos…" : "Sin adjuntos."}</p>
          )}
          {archivos.length > 0 && (
            <ul>
              {archivos.map((a) => (
                <li key={a.id}>
                  <a href={`${base}/${a.id}`} download>
                    Descargar {a.mime.split("/")[1].toUpperCase()} del{" "}
                    {fecha.format(new Date(a.creadoEn))}
                  </a>
                  <small>
                    {" "}
                    · {Math.ceil(a.tamano / 1024)} KB · Revisar conservación
                    desde el {fecha.format(new Date(a.revisarDesde))}
                  </small>
                  {onSeleccionar && (
                    <button
                      type="button"
                      className={`${styles.button} ${styles.outline}`}
                      onClick={() => onSeleccionar(a.id)}
                    >
                      Usar como evidencia
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
          {puedeSubir && (
            <form onSubmit={enviar}>
              <label>
                {conservacion[tipo].etiqueta} (PDF, JPG o PNG, hasta 5 MB)
                <input
                  type="file"
                  name="archivo"
                  accept={formatosAdjunto.join(",")}
                  required
                  disabled={ocupado}
                />
              </label>
              <button
                className={`${styles.button} ${styles.outline}`}
                type="submit"
                disabled={ocupado}
              >
                Adjuntar
              </button>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
