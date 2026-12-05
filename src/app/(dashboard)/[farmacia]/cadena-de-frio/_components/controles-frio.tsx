"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { type FormEvent, useRef, useState } from "react";
import {
  CamposTemperatura,
  prepararTemperatura,
  temperaturaVacia,
} from "@/components/campos-temperatura";
import g from "@/components/gestion.module.css";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import type { Pharmacy } from "@/lib/auth/pharmacies";
import { cadenaFrioSchema } from "@/lib/types/cadena-de-frio";
import styles from "./cadena-de-frio.module.css";

type Opcion = { id: number; nombre: string };
type Producto = Opcion & {
  frioMinimo: number | null;
  frioMaximo: number | null;
  frioReferencia: string | null;
};
type Accion = "EQUIPO" | "PRODUCTO" | "LECTURA" | "DECISION";
const titulos = {
  EQUIPO: "Registrar equipo",
  PRODUCTO: "Configurar fármaco refrigerado",
  LECTURA: "Registrar lectura",
  DECISION: "Registrar decisión",
};
const instrucciones = {
  EQUIPO: "Asocia el equipo a su ubicación de inventario.",
  PRODUCTO: "Registra las condiciones de conservación de una presentación.",
  LECTURA: "Ingresa los valores y la hora observados en la simulación.",
  DECISION:
    "La decisión quedará vinculada al incidente y a las unidades afectadas.",
};

export function AccionFrio({
  farmacia,
  accion,
  ubicaciones = [],
  productos = [],
  equipoId,
  incidenteId,
}: {
  farmacia: Pharmacy;
  accion: Accion;
  ubicaciones?: Opcion[];
  productos?: Producto[];
  equipoId?: number;
  incidenteId?: number;
}) {
  const router = useRouter();
  const client = useQueryClient();
  const [abierto, setAbierto] = useState(false);
  const [productoId, setProductoId] = useState(0);
  const [ubicacion, setUbicacion] = useState("");
  const [lectura, setLectura] = useState(temperaturaVacia);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  const [aviso, setAviso] = useState("");
  const intento = useRef<{ huella: string; clave: string } | null>(null);
  const producto = productos.find((p) => p.id === productoId);

  function abrir() {
    setError("");
    setAviso("");
    setUbicacion("");
    setProductoId(0);
    setLectura(temperaturaVacia);
    intento.current = null;
    setAbierto(true);
  }

  async function guardar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const campos = new FormData(e.currentTarget);
    const datos = {
      accion,
      equipoId,
      incidenteId,
      ...Object.fromEntries(campos),
    };
    const huella = JSON.stringify({ ...datos, lectura });
    if (intento.current?.huella !== huella)
      intento.current = { huella, clave: crypto.randomUUID() };
    const parsed = cadenaFrioSchema.safeParse({
      ...datos,
      medicamentoId: productoId,
      ubicacionId: Number(ubicacion) || undefined,
      minima: campos.get("minima") ? Number(campos.get("minima")) : undefined,
      maxima: campos.get("maxima") ? Number(campos.get("maxima")) : undefined,
      lectura: prepararTemperatura(lectura),
      clave: intento.current.clave,
    });
    setError("");
    if (!parsed.success)
      return setError(parsed.error.issues[0]?.message ?? "Revisa los datos.");
    setOcupado(true);
    try {
      const respuesta = await fetch(`/api/${farmacia}/cadena-de-frio`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
      });
      const resultado = await respuesta.json().catch(() => ({}));
      if (!respuesta.ok)
        throw new Error(resultado.error ?? "No se pudo registrar.");
      await Promise.all([
        client.invalidateQueries({ queryKey: ["cuarentena", farmacia] }),
        client.invalidateQueries({ queryKey: ["fefo-control"] }),
        client.invalidateQueries({ queryKey: ["private-stock"] }),
        client.invalidateQueries({ queryKey: ["private-stock-options"] }),
      ]);
      setAbierto(false);
      setAviso(
        resultado.incidenteId
          ? `Lectura registrada en el incidente #${resultado.incidenteId}.`
          : "Registro guardado.",
      );
      router.refresh();
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "No se pudo guardar el registro.",
      );
    } finally {
      setOcupado(false);
    }
  }

  return (
    <div>
      <Button variant="outline" onClick={abrir}>
        {titulos[accion]}
      </Button>
      {aviso && <p role="status">{aviso}</p>}
      <Modal
        open={abierto}
        onOpenChange={(open) => !ocupado && setAbierto(open)}
        title={titulos[accion]}
        description={instrucciones[accion]}
      >
        <form className={`${g.form} ${styles.formulario}`} onSubmit={guardar}>
          {accion === "EQUIPO" && (
            <>
              <label>
                Nombre del equipo{" "}
                <input name="nombre" minLength={2} maxLength={100} required />
              </label>
              <label>
                Ubicación exclusiva del equipo
                <select
                  value={ubicacion}
                  onChange={(e) => setUbicacion(e.target.value)}
                  required
                >
                  <option value="">Selecciona una ubicación</option>
                  {ubicaciones.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.nombre}
                    </option>
                  ))}
                  {farmacia === "asistencial" && (
                    <option value="nueva">Crear ubicación de bodega</option>
                  )}
                </select>
              </label>
              {ubicacion === "nueva" && (
                <label>
                  Nombre de la ubicación{" "}
                  <input
                    name="nuevaUbicacion"
                    minLength={2}
                    maxLength={100}
                    required
                  />
                </label>
              )}
            </>
          )}
          {accion === "PRODUCTO" && (
            <label>
              Presentación
              <select
                value={productoId || ""}
                onChange={(e) => setProductoId(Number(e.target.value))}
                required
              >
                <option value="">Selecciona un fármaco</option>
                {productos.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nombre}
                  </option>
                ))}
              </select>
            </label>
          )}
          {(accion === "EQUIPO" || accion === "PRODUCTO") && (
            <div className={g.form} key={productoId}>
              <label>
                Límite mínimo (°C){" "}
                <input
                  type="number"
                  step="any"
                  min={-100}
                  max={100}
                  name="minima"
                  defaultValue={producto?.frioMinimo ?? ""}
                  required
                />
              </label>
              <label>
                Límite máximo (°C){" "}
                <input
                  type="number"
                  step="any"
                  min={-100}
                  max={100}
                  name="maxima"
                  defaultValue={producto?.frioMaximo ?? ""}
                  required
                />
              </label>
              {accion === "PRODUCTO" && (
                <label>
                  Referencia de conservación{" "}
                  <input
                    name="referencia"
                    minLength={3}
                    maxLength={180}
                    defaultValue={producto?.frioReferencia ?? ""}
                    required
                  />
                </label>
              )}
            </div>
          )}
          {accion === "LECTURA" && (
            <CamposTemperatura
              titulo="Temperatura del equipo"
              value={lectura}
              onChange={setLectura}
              requerida
            />
          )}
          {accion === "DECISION" && (
            <>
              <label>
                Decisión
                <select name="decision">
                  <option value="MANTENER">Mantener cuarentena</option>
                  <option value="LIBERAR">Liberar existencias</option>
                  <option value="BAJA">Confirmar baja de existencias</option>
                </select>
              </label>
              <label>
                Motivo{" "}
                <textarea
                  name="motivo"
                  minLength={5}
                  maxLength={500}
                  required
                />
              </label>
              <label>
                Referencia de respaldo{" "}
                <input name="respaldo" minLength={3} maxLength={180} required />
              </label>
            </>
          )}
          {error && (
            <p className={g.error} role="alert">
              {error}
            </p>
          )}
          <Button type="submit" disabled={ocupado}>
            {ocupado ? "Guardando…" : "Guardar"}
          </Button>
        </form>
      </Modal>
    </div>
  );
}
