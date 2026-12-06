"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import type { Pharmacy } from "@/lib/auth/pharmacies";
import { enviar } from "@/lib/client-api";
import type { ResultadoContingencia } from "@/lib/types/contingencia";

const estados = {
  POR_CONCILIAR: "Por conciliar",
  CONCILIADA: "Conciliada",
  REGISTRADA: "Ya registrada",
  REVISAR: "Requiere revisión",
} as const;

export function ImportarContingencia({ farmacia }: { farmacia: Pharmacy }) {
  const router = useRouter();
  const [preview, setPreview] = useState<{
    texto: string;
    filas: ResultadoContingencia[];
  }>();
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  const api = `/api/${farmacia}/contingencia`;
  async function procesar(texto: string, confirmar: string[] = []) {
    setOcupado(true);
    setError("");
    try {
      const filas = await enviar<ResultadoContingencia[]>(api, "POST", {
        texto,
        confirmar,
      });
      setPreview({ texto, filas });
      if (confirmar.length) router.refresh();
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "No se pudo procesar la planilla.",
      );
    } finally {
      setOcupado(false);
    }
  }
  async function abrir(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const archivo = new FormData(e.currentTarget).get("planilla");
    if (!(archivo instanceof File) || !archivo.size || archivo.size > 150_000) {
      setError("Selecciona un CSV de hasta 150 KB.");
      return;
    }
    setPreview(undefined);
    await procesar(await archivo.text());
  }
  return (
    <section className="pos-panel" aria-busy={ocupado}>
      <h2>Conciliar planilla</h2>
      <p>
        <a href={api} download>
          Descargar plantilla{" "}
          {farmacia === "privada" ? "de ventas" : "de entregas"} (CSV)
        </a>
      </p>
      <form className="pos-controles" onSubmit={abrir}>
        <label>
          Planilla completada
          <input
            name="planilla"
            type="file"
            accept=".csv,text/csv"
            required
            disabled={ocupado}
            onChange={() => setPreview(undefined)}
          />
        </label>
        <Button type="submit" variant="outline" disabled={ocupado}>
          Revisar planilla
        </Button>
      </form>
      {error && <p role="alert">{error}</p>}
      {preview && (
        <div aria-live="polite">
          <ul>
            {preview.filas.map((r) => (
              <li key={r.clave}>
                <strong>
                  {r.folio}
                  {r.sucursalId && ` · Sucursal #${r.sucursalId}`} ·{" "}
                  {estados[r.estado]}
                </strong>{" "}
                · {r.mensaje}
                {r.operacionId && ` #${r.operacionId}`}
              </li>
            ))}
          </ul>
          {preview.filas.some((f) => f.estado === "POR_CONCILIAR") && (
            <Button
              disabled={ocupado}
              onClick={() =>
                void procesar(
                  preview.texto,
                  preview.filas
                    .filter((f) => f.estado === "POR_CONCILIAR")
                    .map((f) => f.clave),
                )
              }
            >
              Confirmar conciliación
            </Button>
          )}
        </div>
      )}
    </section>
  );
}
