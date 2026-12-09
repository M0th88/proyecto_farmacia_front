"use client";

import { useEffect, useState } from "react";
import type { BandejaPendientes } from "@/lib/asistencial/recetas";
import { etiquetaMotivoPendiente } from "@/lib/validation/dispensacion";
import { hoyChile } from "@/lib/validation/recetas";
import styles from "./dispensacion.module.css";

const fechaHora = new Intl.DateTimeFormat("es-CL", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "America/Santiago",
});

export function Pendientes({
  onAbrir,
}: {
  onAbrir: (rut: string, recetaId: number, medicamentoId: number) => void;
}) {
  const [resueltos, setResueltos] = useState(false);
  const [pagina, setPagina] = useState(0);
  const [carga, setCarga] = useState(0);
  const [data, setData] = useState<BandejaPendientes | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({
      pagina: String(pagina),
      estado: resueltos ? "resueltos" : "pendientes",
    });
    fetch(`/api/asistencial/recetas?${params}`, {
      signal: controller.signal,
      cache: "no-store",
    })
      .then(async (response) => {
        const body = await response.json();
        if (!response.ok)
          throw new Error(body.error ?? "No se pudo abrir la bandeja.");
        if (!controller.signal.aborted) setData(body);
      })
      .catch((error) => {
        if (!controller.signal.aborted) setError(error.message);
      });
    return () => controller.abort();
  }, [pagina, resueltos, carga]);

  function cambiar(pagina: number, resueltos: boolean) {
    setData(null);
    setError("");
    setPagina(pagina);
    setResueltos(resueltos);
    setCarga((n) => n + 1);
  }

  return (
    <section className="pos-panel">
      <h2>Pendientes de dispensación</h2>
      <div className={styles.programas}>
        <button
          type="button"
          aria-pressed={!resueltos}
          onClick={() => cambiar(0, false)}
        >
          Abiertos
        </button>
        <button
          type="button"
          aria-pressed={resueltos}
          onClick={() => cambiar(0, true)}
        >
          Resueltos
        </button>
        <button type="button" onClick={() => cambiar(pagina, resueltos)}>
          Actualizar
        </button>
      </div>
      {error && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}
      {!data && !error && <p role="status">Cargando pendientes…</p>}
      {data && (
        <>
          {data.filas.length ? (
            <div className={styles.desplazable}>
              <table className={styles.tabla}>
                <thead>
                  <tr>
                    <th>Paciente y receta</th>
                    <th>Medicamento</th>
                    <th>Unidades pendientes</th>
                    <th>Motivo y próximo paso</th>
                    <th>{resueltos ? "Resolución" : "Fecha y responsable"}</th>
                    <th>Acción</th>
                  </tr>
                </thead>
                <tbody>
                  {data.filas.map((l) => (
                    <tr key={`${l.recetaId}-${l.medicamentoId}`}>
                      <td>
                        {l.paciente.nombre}
                        <br />
                        <small>
                          {l.paciente.rut} · {l.folio} · {l.programa}
                        </small>
                      </td>
                      <td>{l.medicamento}</td>
                      <td>{l.pendiente}</td>
                      <td>
                        {l.motivo && etiquetaMotivoPendiente[l.motivo]}
                        <br />
                        <small>{l.proximoPaso}</small>
                      </td>
                      <td>
                        {resueltos ? l.resueltoPor : l.responsable}
                        <br />
                        <small>
                          {(resueltos ? l.resueltoEn : l.pendienteDesde) &&
                            fechaHora.format(
                              new Date(
                                (resueltos ? l.resueltoEn : l.pendienteDesde) ??
                                  "",
                              ),
                            )}
                        </small>
                      </td>
                      <td>
                        {!resueltos && l.vigenteHasta < hoyChile() && (
                          <p>Receta vencida</p>
                        )}
                        <button
                          type="button"
                          className="pos-act"
                          onClick={() =>
                            onAbrir(l.paciente.rut, l.recetaId, l.medicamentoId)
                          }
                        >
                          {resueltos || l.vigenteHasta < hoyChile()
                            ? "Ver receta"
                            : "Retomar"}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="pos-empty">No hay registros para mostrar.</p>
          )}
          {(pagina > 0 || data.siguiente) && (
            <div className={styles.programas}>
              <button
                type="button"
                disabled={pagina === 0}
                onClick={() => cambiar(pagina - 1, resueltos)}
              >
                Anterior
              </button>
              <button
                type="button"
                disabled={!data.siguiente}
                onClick={() => cambiar(pagina + 1, resueltos)}
              >
                Siguiente
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
