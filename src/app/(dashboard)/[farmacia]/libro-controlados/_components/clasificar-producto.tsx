"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { catalogoControlados } from "@/lib/private/controlados";
import { clasesControl, etiquetaControl } from "@/lib/types/controlados";
import styles from "./libro-controlados.module.css";

type Producto = Awaited<ReturnType<typeof catalogoControlados>>[number];

export function ClasificarProducto({ productos }: { productos: Producto[] }) {
  const router = useRouter();
  const [seleccion, seleccionar] = useState(0);
  const [respuesta, setRespuesta] = useState<{ ok: boolean; texto: string }>();
  const [ocupado, setOcupado] = useState(false);
  const producto = productos.find((p) => p.id === seleccion);
  return (
    <details className="pos-panel">
      <summary>Clasificación legal del catálogo</summary>
      <p>
        Revisa la presentación y registra la fuente. La condición de venta se
        configura en Productos y Empaques.
      </p>
      <label>
        Presentación
        <select
          value={seleccion}
          onChange={(e) => {
            seleccionar(Number(e.target.value));
            setRespuesta(undefined);
          }}
          disabled={ocupado}
        >
          <option value={0}>Selecciona una presentación</option>
          {productos.map((p) => (
            <option key={p.id} value={p.id}>
              {[p.nombre, p.concentracion, p.formaFarmaceutica]
                .filter(Boolean)
                .join(" · ")}
              {" — "}
              {etiquetaControl[p.controlLegal]}
            </option>
          ))}
        </select>
      </label>
      {producto && (
        <form
          key={`${producto.id}-${producto.controlRevisadoEn?.toISOString() ?? ""}`}
          className={styles.modalForm}
          onSubmit={async (event) => {
            event.preventDefault();
            const datos = new FormData(event.currentTarget);
            setOcupado(true);
            setRespuesta(undefined);
            try {
              const r = await fetch("/api/privada/libro-controlados", {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  medicamentoId: producto.id,
                  clase: datos.get("clase"),
                  fuente: datos.get("fuente"),
                }),
              });
              const data = await r.json();
              if (!r.ok) throw new Error(data.error);
              setRespuesta({ ok: true, texto: "Clasificación guardada." });
              router.refresh();
            } catch (error) {
              setRespuesta({
                ok: false,
                texto:
                  error instanceof Error
                    ? error.message
                    : "No se pudo guardar.",
              });
            } finally {
              setOcupado(false);
            }
          }}
        >
          <p>
            Condición de venta ·{" "}
            {producto.condicionVenta.replaceAll("_", " ").toLowerCase()}
          </p>
          {producto.controlRevisadoEn && (
            <p>
              Última revisión ·{" "}
              {producto.controlRevisadoEn.toISOString().slice(0, 10)} · Usuario
              #{producto.controlRevisadoPor}
            </p>
          )}
          <label>
            Control legal
            <select name="clase" defaultValue={producto.controlLegal}>
              {clasesControl.map((clase) => (
                <option key={clase} value={clase}>
                  {etiquetaControl[clase]}
                </option>
              ))}
            </select>
          </label>
          <label>
            Fuente o referencia de revisión
            <input
              name="fuente"
              defaultValue={producto.controlFuente ?? ""}
              required
              minLength={3}
              maxLength={200}
            />
          </label>
          <button className={styles.boton} type="submit" disabled={ocupado}>
            Guardar clasificación
          </button>
        </form>
      )}
      {respuesta && (
        <p role={respuesta.ok ? "status" : "alert"}>{respuesta.texto}</p>
      )}
    </details>
  );
}
