"use client";

import { Search, UserRound } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { FormularioTrazabilidadAsistencial } from "@/components/formulario-trazabilidad-asistencial";
import { LoadingPanel } from "@/components/section-loading";
import type { FichaPaciente } from "@/lib/asistencial/dispensacion";
import type { RecetaParaDispensar } from "@/lib/asistencial/recetas";
import { esFiscalizado } from "@/lib/types/controlados";
import { formatRut } from "@/lib/user-input";
import {
  etiquetaMotivoPendiente,
  etiquetaRecetaAsistencial,
  etiquetaTipoPrograma,
  textoPrevision,
} from "@/lib/validation/dispensacion";
import { hoyChile } from "@/lib/validation/recetas";
import styles from "./dispensacion.module.css";
import { NuevaReceta } from "./nueva-receta";
import { Pendientes } from "./pendientes";
import { SolicitudReceta } from "./solicitud-receta";

async function consultar<T>(path: string, params: URLSearchParams): Promise<T> {
  const response = await fetch(`/api/asistencial/${path}?${params}`, {
    cache: "no-store",
  });
  const data = await response.json();
  if (!response.ok)
    throw new Error(data.error ?? "No se pudo cargar el registro.");
  return data;
}

export function Dispensacion({
  fichaInicial,
  recetasIniciales,
  puedeControlar,
}: {
  fichaInicial: FichaPaciente | null;
  recetasIniciales: RecetaParaDispensar[];
  puedeControlar: boolean;
}) {
  const [rut, setRut] = useState(fichaInicial?.rut ?? "");
  const [ficha, setFicha] = useState(fichaInicial);
  const [recetas, setRecetas] = useState(recetasIniciales);
  const [programaId, setProgramaId] = useState(
    fichaInicial?.programas.find((p) => p.vigente)?.id ?? 0,
  );
  const [seleccion, setSeleccion] = useState({ receta: 0, medicamento: 0 });
  const [nueva, setNueva] = useState(false);
  const [vista, setVista] = useState<"atencion" | "pendientes">("atencion");
  const [buscando, setBuscando] = useState(false);
  const [historialOcupado, setHistorialOcupado] = useState(false);
  const [registrando, setRegistrando] = useState(false);
  const [version, setVersion] = useState(0);
  const [error, setError] = useState("");
  const [exito, setExito] = useState("");
  const programa = ficha?.programas.find((p) => p.id === programaId);
  const receta = recetas.find((r) => r.id === seleccion.receta);
  const ocupado = buscando || registrando || historialOcupado;

  async function buscar(rutPaciente: string, recetaId = 0, medicamentoId = 0) {
    setBuscando(true);
    setError("");
    setVista("atencion");
    try {
      const params = new URLSearchParams({ rut: rutPaciente });
      const [paciente, registros] = await Promise.all([
        consultar<FichaPaciente>("pacientes", params),
        consultar<RecetaParaDispensar[]>("recetas", params),
      ]);
      if (recetaId && !registros.some((r) => r.id === recetaId)) {
        params.set("id", String(recetaId));
        registros.unshift(
          ...(await consultar<RecetaParaDispensar[]>("recetas", params)),
        );
      }
      const elegida = registros.find((r) => r.id === recetaId);
      setFicha(paciente);
      setRut(paciente.rut);
      setRecetas(registros);
      setProgramaId(
        elegida?.programaId ??
          paciente.programas.find((p) => p.vigente)?.id ??
          0,
      );
      setSeleccion({ receta: elegida?.id ?? 0, medicamento: medicamentoId });
      setVersion((n) => n + 1);
      return true;
    } catch (error) {
      setFicha(null);
      setRecetas([]);
      setError(
        error instanceof Error ? error.message : "No se pudo cargar la ficha.",
      );
      return false;
    } finally {
      setBuscando(false);
    }
  }

  async function cargarHistorial() {
    if (!ficha?.historialAntes || ocupado) return;
    setHistorialOcupado(true);
    setError("");
    try {
      const anterior = await consultar<FichaPaciente>(
        "pacientes",
        new URLSearchParams({
          rut: ficha.rut,
          antes: String(ficha.historialAntes),
        }),
      );
      setFicha({
        ...ficha,
        historial: [...ficha.historial, ...anterior.historial],
        historialAntes: anterior.historialAntes,
      });
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "No se pudo cargar el historial.",
      );
    } finally {
      setHistorialOcupado(false);
    }
  }

  return (
    <section className="pos-shell">
      <header className="pos-header">
        <div>
          <h1>Dispensación</h1>
          <span>
            Registra recetas, entregas sin costo y solicitudes pendientes.
          </span>
          <nav className="pos-accesos" aria-label="Accesos de dispensación">
            <Link href="/asistencial/pacientes">Pacientes</Link>
            <Link href="/asistencial/programas">Programas</Link>
            <Link href="/asistencial/remesas">Remesas CENABAST</Link>
            <Link href="/asistencial/dispensacion?vista=pendientes">
              Pendientes históricos
            </Link>
          </nav>
        </div>
      </header>
      <div className={styles.programas}>
        <button
          type="button"
          disabled={ocupado}
          aria-pressed={vista === "atencion"}
          onClick={() => setVista("atencion")}
        >
          Atención
        </button>
        <button
          type="button"
          disabled={ocupado}
          aria-pressed={vista === "pendientes"}
          onClick={() => setVista("pendientes")}
        >
          Bandeja de pendientes
        </button>
      </div>
      {vista === "pendientes" ? (
        <Pendientes
          onAbrir={(r, id, m) => {
            setExito("");
            void buscar(r, id, m);
          }}
        />
      ) : (
        <>
          <section className="pos-panel">
            <form
              className={styles.buscar}
              onSubmit={(e) => {
                e.preventDefault();
                if (rut && !ocupado) {
                  setExito("");
                  void buscar(rut);
                }
              }}
            >
              <label>
                RUT del paciente
                <input
                  value={rut}
                  placeholder="12.345.678-9"
                  onChange={(e) => setRut(formatRut(e.target.value))}
                />
              </label>
              <button type="submit" disabled={!rut || ocupado}>
                <Search aria-hidden size={16} />
                {buscando ? "Buscando…" : "Buscar"}
              </button>
            </form>
            {exito && (
              <p className={styles.exito} role="status">
                {exito}
              </p>
            )}
            {error && (
              <p className={styles.error} role="alert">
                {error}
              </p>
            )}
          </section>
          {buscando && <LoadingPanel title="Ficha del paciente" />}
          {ficha && !buscando && (
            <>
              <section className="pos-panel">
                <div className={styles.paciente}>
                  <UserRound aria-hidden size={28} />
                  <div>
                    <h2>{ficha.nombre}</h2>
                    <small>
                      {ficha.rut} ·{" "}
                      {textoPrevision(ficha.prevision, ficha.tramoFonasa)}
                    </small>
                  </div>
                </div>
                {ficha.prevision !== "FONASA" && (
                  <p className={styles.aviso} role="note">
                    {ficha.prevision
                      ? "Confirma el derecho del paciente a retiro sin costo en su programa."
                      : "Previsión sin registrar. Revisa los datos en Pacientes."}
                  </p>
                )}
                {ficha.programas.length ? (
                  <div
                    className={styles.programas}
                    role="radiogroup"
                    aria-label="Programa"
                  >
                    {ficha.programas.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        role="radio"
                        aria-checked={p.id === programaId}
                        disabled={ocupado}
                        onClick={() => {
                          setProgramaId(p.id);
                          setSeleccion({ receta: 0, medicamento: 0 });
                        }}
                      >
                        <b>{p.nombre}</b>
                        <small>
                          {etiquetaTipoPrograma[p.tipo]}
                          {!p.vigente && " · Inscripción no vigente"}
                        </small>
                      </button>
                    ))}
                  </div>
                ) : (
                  <p>
                    El paciente no está inscrito en programas.{" "}
                    <Link href="/asistencial/pacientes">Abrir Pacientes</Link>
                  </p>
                )}
                {programa && (
                  <div className={styles.buscar}>
                    <label>
                      Receta
                      <select
                        value={receta?.id ?? 0}
                        disabled={ocupado}
                        onChange={(e) =>
                          setSeleccion({
                            receta: Number(e.target.value),
                            medicamento: 0,
                          })
                        }
                      >
                        <option value={0}>Selecciona una receta</option>
                        {recetas
                          .filter((r) => r.programaId === programa.id)
                          .map((r) => (
                            <option key={r.id} value={r.id}>
                              {r.folio} · {etiquetaRecetaAsistencial[r.tipo]} ·{" "}
                              {r.vigenteHasta < hoyChile()
                                ? "Vencida"
                                : `Hasta ${r.vigenteHasta}`}
                            </option>
                          ))}
                      </select>
                    </label>
                    <button
                      type="button"
                      disabled={
                        !programa.vigente ||
                        !programa.medicamentos.length ||
                        ocupado
                      }
                      onClick={() => setNueva(true)}
                    >
                      Registrar receta
                    </button>
                  </div>
                )}
              </section>
              {puedeControlar &&
                programa?.vigente &&
                receta &&
                receta.vigenteHasta >= hoyChile() &&
                receta.lineas.some((l) => esFiscalizado(l.controlLegal)) && (
                  <section className="pos-panel">
                    <h2>Revisión de documento institucional</h2>
                    {receta.lineas
                      .filter((l) => esFiscalizado(l.controlLegal))
                      .map((l) =>
                        l.revisada ? (
                          <p key={l.medicamentoId}>
                            {l.medicamento} · Revisión registrada
                          </p>
                        ) : (
                          ["RECETA_CHEQUE", "RECETA_RETENIDA"].includes(
                            l.condicionVenta,
                          ) && (
                            <FormularioTrazabilidadAsistencial
                              key={l.medicamentoId}
                              titulo={`Revisar ${l.medicamento} · ${l.condicionVenta === "RECETA_CHEQUE" ? "Receta cheque" : "Receta retenida"}`}
                              accion="REVISAR"
                              datos={{
                                recetaId: receta.id,
                                medicamentoId: l.medicamentoId,
                                documento: l.condicionVenta,
                              }}
                              campos={[
                                {
                                  nombre: "referencia",
                                  etiqueta:
                                    "Referencia del original institucional verificado",
                                  max: 120,
                                },
                              ]}
                              onSaved={() => buscar(ficha.rut, receta.id)}
                            />
                          )
                        ),
                      )}
                  </section>
                )}
              {programa && receta && (
                <SolicitudReceta
                  key={`${receta.id}-${version}-${seleccion.medicamento}`}
                  ficha={ficha}
                  programa={programa}
                  receta={receta}
                  puedeControlar={puedeControlar}
                  enfocar={seleccion.medicamento}
                  onBusy={setRegistrando}
                  onSaved={async (id, unidades) => {
                    setExito(
                      unidades
                        ? `Entrega #${id} registrada. Unidades entregadas: ${unidades}.`
                        : `Solicitud #${id} registrada sin entrega.`,
                    );
                    await buscar(ficha.rut, receta.id);
                  }}
                />
              )}
              {programa && nueva && (
                <NuevaReceta
                  ficha={ficha}
                  programa={programa}
                  onClose={() => setNueva(false)}
                  onSaved={async (id) => {
                    setNueva(false);
                    setExito(
                      "Receta registrada. Ahora puedes ingresar las unidades solicitadas.",
                    );
                    await buscar(ficha.rut, id);
                  }}
                />
              )}
              {ficha.historial.length > 0 && (
                <section className="pos-panel">
                  <h2>Historial de entregas y solicitudes</h2>
                  <div className={styles.desplazable}>
                    <table className={styles.tabla}>
                      <thead>
                        <tr>
                          <th>Número y fecha</th>
                          <th>Programa y receta</th>
                          <th>Retiró</th>
                          <th>Medicamentos</th>
                          <th>Comprobante</th>
                        </tr>
                      </thead>
                      <tbody>
                        {ficha.historial.map((h) => (
                          <tr key={h.id}>
                            <td>
                              #{h.id} · {h.fecha}
                              <br />
                              <small>
                                {h.entregada
                                  ? "Entrega"
                                  : "Solicitud sin entrega"}
                              </small>
                            </td>
                            <td>
                              {h.programa}
                              <br />
                              <small>
                                {h.receta.folio || "Sin folio registrado"} ·{" "}
                                {h.receta.fecha}
                                <br />
                                {h.receta.prescriptor}
                              </small>
                            </td>
                            <td>{h.retira}</td>
                            <td>
                              {h.detalle || "Sin unidades entregadas"}
                              {h.solicitudes.map((s) => (
                                <div key={s.id}>
                                  <small>
                                    {s.nombre} · solicitadas {s.solicitada} ·
                                    pendiente al registrar {s.pendiente}
                                    {s.prescrita !== null &&
                                      ` · prescritas ${s.prescrita}`}
                                    {s.disponible !== null &&
                                      ` · stock apto ${s.disponible}`}
                                    {s.saldo !== null && ` · saldo ${s.saldo}`}
                                    {s.indicacion && ` · ${s.indicacion}`}
                                    {s.motivo &&
                                      ` · ${etiquetaMotivoPendiente[s.motivo]}`}
                                    {s.proximoPaso && ` · ${s.proximoPaso}`}
                                  </small>
                                </div>
                              ))}
                            </td>
                            <td>
                              {h.entregada ? (
                                <Link
                                  prefetch={false}
                                  href={`/asistencial/dispensacion/comprobante/${h.id}`}
                                >
                                  Ver comprobante #{h.id}
                                </Link>
                              ) : (
                                "—"
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {ficha.historialAntes && (
                    <button
                      type="button"
                      className="pos-act"
                      disabled={ocupado}
                      onClick={cargarHistorial}
                    >
                      {historialOcupado
                        ? "Cargando…"
                        : "Ver registros anteriores"}
                    </button>
                  )}
                </section>
              )}
            </>
          )}
        </>
      )}
    </section>
  );
}
