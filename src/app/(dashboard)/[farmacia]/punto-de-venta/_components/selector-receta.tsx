"use client";

import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import type { Producto } from "@/lib/types/punto-de-venta";
import type { RecetaPos } from "@/lib/types/recetas";
import { formatRut } from "@/lib/user-input";
import {
  consultaRecetaSchema,
  etiquetaTipoReceta,
  recetaExigida,
  revisionRecetaSchema,
  type TipoReceta,
} from "@/lib/validation/recetas";
import { RecetaForm, recetaVacia, validarReceta } from "./receta-form";
import styles from "./receta-form.module.css";

type LineaBorrador = {
  clave: string;
  medicamentoId: number;
  cantidadPrescrita: string;
};

const lineaVacia = (): LineaBorrador => ({
  clave: crypto.randomUUID(),
  medicamentoId: 0,
  cantidadPrescrita: "",
});

export function SelectorReceta({
  tipo,
  sucursalId,
  productos,
  puedeRevisar,
  seleccionada,
  onChange,
  onPendingChange,
  disabled,
}: {
  tipo: TipoReceta;
  sucursalId: number;
  productos: Producto[];
  puedeRevisar: boolean;
  seleccionada?: RecetaPos;
  onChange: (receta?: RecetaPos) => void;
  onPendingChange: (pending: boolean) => void;
  disabled: boolean;
}) {
  const [numero, setNumero] = useState("");
  const [rut, setRut] = useState("");
  const [borrador, setBorrador] = useState(() => recetaVacia(tipo));
  const [lineas, setLineas] = useState<LineaBorrador[]>([]);
  const [referencia, setReferencia] = useState("");
  const [motivo, setMotivo] = useState("");
  const [permiteParcial, setPermiteParcial] = useState(false);
  const [modo, setModo] = useState<"buscar" | "registrar" | "rechazar">(
    "buscar",
  );
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  const [estado, setEstado] = useState("");
  const opciones = productos.filter(
    (producto) => recetaExigida(producto.condicionVenta) === tipo,
  );
  const bloqueado = disabled || ocupado || !sucursalId;

  async function buscar(id: string, pacienteRut: string) {
    const parsed = consultaRecetaSchema.safeParse({
      id,
      sucursalId,
      pacienteRut,
    });
    if (!parsed.success)
      return setError(
        parsed.error.issues[0]?.path[0] === "id"
          ? "Ingresa el número interno de la receta."
          : (parsed.error.issues[0]?.message ??
              "Revisa los datos de la consulta."),
      );
    setEstado("");
    setError("");
    setOcupado(true);
    onPendingChange(true);
    try {
      const params = new URLSearchParams({
        id: String(parsed.data.id),
        sucursalId: String(sucursalId),
        pacienteRut: parsed.data.pacienteRut,
      });
      const response = await fetch(`/api/privada/recetas?${params}`, {
        cache: "no-store",
        signal: AbortSignal.timeout(15000),
      });
      const data = await response.json();
      if (!response.ok)
        throw new Error(data.error ?? "No se pudo consultar la receta.");
      if (data.tipo !== tipo)
        throw new Error("La receta encontrada es de otro tipo.");
      onChange(data);
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "No se pudo consultar la receta.",
      );
    } finally {
      setOcupado(false);
      onPendingChange(false);
    }
  }

  async function revisar(resultado: "APROBADA" | "RECHAZADA") {
    setEstado("");
    setError("");
    let input;
    if (resultado === "APROBADA") {
      const valida = validarReceta(borrador, tipo);
      if ("error" in valida) return setError(valida.error);
      input = {
        resultado,
        sucursalId,
        referenciaDocumento: referencia,
        receta: valida.receta,
        permiteParcial,
        lineas: lineas.map(({ medicamentoId, cantidadPrescrita }) => ({
          medicamentoId,
          cantidadPrescrita: Number(cantidadPrescrita),
        })),
      };
    } else {
      input = {
        resultado,
        sucursalId,
        referenciaDocumento: referencia,
        motivo,
      };
    }
    const parsed = revisionRecetaSchema.safeParse(input);
    if (!parsed.success)
      return setError(parsed.error.issues[0]?.message ?? "Revisa los datos.");
    setOcupado(true);
    onPendingChange(true);
    try {
      const response = await fetch("/api/privada/recetas", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
        signal: AbortSignal.timeout(15000),
      });
      const data = await response.json();
      if (!response.ok)
        throw new Error(data.error ?? "No se pudo guardar la revisión.");
      if (data.resultado === "APROBADA") onChange(data.receta);
      else setEstado(`Rechazo #${data.id} registrado.`);
      setBorrador(recetaVacia(tipo));
      setReferencia("");
      setMotivo("");
      setLineas([]);
      setPermiteParcial(false);
      setModo("buscar");
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "No se pudo guardar la revisión.",
      );
    } finally {
      setOcupado(false);
      onPendingChange(false);
    }
  }

  return (
    <fieldset className={styles.receta} disabled={bloqueado}>
      <legend>{etiquetaTipoReceta[tipo]}</legend>
      {seleccionada ? (
        <>
          <p>
            <strong>Receta #{seleccionada.id}</strong> ·{" "}
            {seleccionada.pacienteRut}
          </p>
          <ul className={styles.lineasResumen}>
            {seleccionada.lineas.map((linea) => (
              <li key={linea.medicamentoId}>
                {linea.presentacion} · Saldo{" "}
                {linea.cantidadPrescrita - linea.cantidadDispensada} de{" "}
                {linea.cantidadPrescrita} presentaciones
              </li>
            ))}
          </ul>
          <div className={styles.acciones}>
            <Button
              variant="outline"
              onClick={() =>
                void buscar(String(seleccionada.id), seleccionada.pacienteRut)
              }
            >
              Consultar saldo
            </Button>
            <Button
              variant="outline"
              onClick={() => {
                onChange();
                setError("");
              }}
            >
              Cambiar receta
            </Button>
          </div>
        </>
      ) : (
        <>
          {puedeRevisar && (
            <div className={styles.acciones}>
              <Button
                variant="outline"
                aria-pressed={modo === "buscar"}
                onClick={() => setModo("buscar")}
              >
                Buscar
              </Button>
              <Button
                variant="outline"
                aria-pressed={modo === "registrar"}
                onClick={() => {
                  if (!lineas.length) setLineas([lineaVacia()]);
                  setModo("registrar");
                }}
              >
                Registrar receta
              </Button>
              <Button
                variant="outline"
                aria-pressed={modo === "rechazar"}
                onClick={() => setModo("rechazar")}
              >
                Registrar rechazo
              </Button>
            </div>
          )}
          {modo === "buscar" ? (
            <>
              <div className={styles.grid}>
                <label>
                  Número interno
                  <input
                    inputMode="numeric"
                    maxLength={10}
                    value={numero}
                    onChange={(event) => setNumero(event.target.value)}
                  />
                </label>
                <label>
                  RUT del paciente
                  <input
                    value={rut}
                    onChange={(event) => setRut(formatRut(event.target.value))}
                  />
                </label>
              </div>
              <div className={styles.acciones}>
                <Button onClick={() => void buscar(numero, rut)}>
                  Usar receta revisada
                </Button>
                <Link href="/privada/recetas" target="_blank" rel="noreferrer">
                  Ver registros de recetas
                </Link>
              </div>
              {!puedeRevisar && (
                <p className={styles.nota}>
                  Solicita la revisión del original a un usuario autorizado.
                </p>
              )}
            </>
          ) : (
            <>
              <div className={styles.grid}>
                <label className={styles.ancho}>
                  Referencia del original
                  <input
                    maxLength={120}
                    value={referencia}
                    onChange={(event) => setReferencia(event.target.value)}
                    placeholder="Código único de archivo o identificador digital"
                  />
                </label>
                {modo === "rechazar" && (
                  <label className={styles.ancho}>
                    Motivo del rechazo
                    <textarea
                      maxLength={500}
                      value={motivo}
                      onChange={(event) => setMotivo(event.target.value)}
                    />
                  </label>
                )}
              </div>
              {modo === "registrar" && (
                <>
                  <RecetaForm value={borrador} onChange={setBorrador} />
                  <fieldset className={styles.grupo}>
                    <legend>Líneas prescritas</legend>
                    <p className={styles.nota}>
                      Transcribe las presentaciones y las cantidades del
                      documento original.
                    </p>
                    {lineas.map((linea) => (
                      <div className={styles.grid} key={linea.clave}>
                        <label>
                          Presentación
                          <select
                            value={linea.medicamentoId}
                            onChange={(event) => {
                              const medicamentoId = Number(event.target.value);
                              setLineas(
                                lineas.map((actual) =>
                                  actual.clave === linea.clave
                                    ? { ...actual, medicamentoId }
                                    : actual,
                                ),
                              );
                            }}
                          >
                            <option value={0}>Selecciona del catálogo</option>
                            {opciones.map((producto) => (
                              <option key={producto.id} value={producto.id}>
                                {[
                                  producto.nombre,
                                  producto.concentracion,
                                  producto.formaFarmaceutica,
                                ]
                                  .filter(Boolean)
                                  .join(" · ")}{" "}
                                · #{producto.id}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Cantidad prescrita (presentaciones)
                          <input
                            type="number"
                            inputMode="numeric"
                            min={1}
                            step={1}
                            value={linea.cantidadPrescrita}
                            onChange={(event) => {
                              const cantidadPrescrita = event.target.value;
                              setLineas(
                                lineas.map((actual) =>
                                  actual.clave === linea.clave
                                    ? { ...actual, cantidadPrescrita }
                                    : actual,
                                ),
                              );
                            }}
                          />
                        </label>
                        <div className={styles.ancho}>
                          <Button
                            variant="outline"
                            onClick={() =>
                              setLineas(
                                lineas.filter(
                                  ({ clave }) => clave !== linea.clave,
                                ),
                              )
                            }
                          >
                            Quitar línea
                          </Button>
                        </div>
                      </div>
                    ))}
                    <div>
                      <Button
                        variant="outline"
                        disabled={lineas.length >= 100}
                        onClick={() => setLineas([...lineas, lineaVacia()])}
                      >
                        Agregar línea
                      </Button>
                    </div>
                  </fieldset>
                  {tipo === "SIMPLE" && (
                    <label className={styles.casilla}>
                      <input
                        type="checkbox"
                        checked={permiteParcial}
                        onChange={(event) =>
                          setPermiteParcial(event.target.checked)
                        }
                      />
                      Autorizo despacho parcial según la revisión del original
                    </label>
                  )}
                </>
              )}
              <div>
                <Button
                  onClick={() =>
                    void revisar(
                      modo === "registrar" ? "APROBADA" : "RECHAZADA",
                    )
                  }
                >
                  {modo === "registrar"
                    ? "Confirmar revisión y usar receta"
                    : "Confirmar rechazo"}
                </Button>
              </div>
            </>
          )}
        </>
      )}
      {ocupado && <p role="status">Procesando…</p>}
      {estado && <p role="status">{estado}</p>}
      {error && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}
    </fieldset>
  );
}
