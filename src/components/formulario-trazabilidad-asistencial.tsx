"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { enviar } from "@/lib/client-api";
import type { OperacionAsistencial } from "@/lib/types/trazabilidad-asistencial";
import g from "./gestion.module.css";

type Campo = {
  nombre: string;
  etiqueta: string;
  opciones?: { valor: string | number; texto: string }[];
  entero?: boolean;
  max?: number;
};

export function FormularioTrazabilidadAsistencial({
  titulo,
  accion,
  datos,
  campos,
  onSaved,
}: {
  titulo: string;
  accion: OperacionAsistencial["accion"];
  datos?: Record<string, number | string>;
  campos: Campo[];
  onSaved?: () => Promise<unknown>;
}) {
  const [clave, setClave] = useState(() => crypto.randomUUID());
  const [ocupado, setOcupado] = useState(false);
  const [resultado, setResultado] = useState<{
    error: boolean;
    texto: string;
  }>();
  const router = useRouter();

  async function guardar(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (ocupado) return;
    const form = event.currentTarget;
    const values = new FormData(form);
    const camposEditados = Object.fromEntries(
      campos.map((c) => [
        c.nombre,
        c.entero ? Number(values.get(c.nombre)) : values.get(c.nombre),
      ]),
    );
    setOcupado(true);
    setResultado(undefined);
    try {
      const { id } = await enviar<{ id: number }>(
        "/api/asistencial/trazabilidad",
        "POST",
        {
          ...datos,
          ...camposEditados,
          accion,
          claveOperacion: clave,
        },
      );
      form.reset();
      setClave(crypto.randomUUID());
      setResultado({ error: false, texto: `Registro #${id} guardado.` });
      if (onSaved) await onSaved();
      else router.refresh();
    } catch (error) {
      setResultado({
        error: true,
        texto: error instanceof Error ? error.message : "No se pudo guardar.",
      });
    } finally {
      setOcupado(false);
    }
  }

  return (
    <details>
      <summary>{titulo}</summary>
      <form className={g.form} onSubmit={guardar}>
        <div className={g.campos}>
          {campos.map((c) => (
            <label key={c.nombre}>
              {c.etiqueta}
              {c.opciones ? (
                <select name={c.nombre} required defaultValue="">
                  <option value="">Selecciona…</option>
                  {c.opciones.map((o) => (
                    <option key={o.valor} value={o.valor}>
                      {o.texto}
                    </option>
                  ))}
                </select>
              ) : c.entero ? (
                <input
                  name={c.nombre}
                  type="number"
                  min={1}
                  max={c.max}
                  required
                />
              ) : (
                <input
                  name={c.nombre}
                  minLength={3}
                  maxLength={c.max ?? 300}
                  required
                />
              )}
            </label>
          ))}
        </div>
        {resultado && (
          <p
            role={resultado.error ? "alert" : "status"}
            className={resultado.error ? g.error : g.ok}
          >
            {resultado.texto}
          </p>
        )}
        <button type="submit" className={g.primario} disabled={ocupado}>
          {ocupado ? "Guardando…" : "Confirmar"}
        </button>
      </form>
    </details>
  );
}
