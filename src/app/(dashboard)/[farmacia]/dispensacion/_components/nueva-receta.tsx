"use client";

import { type FormEvent, useState } from "react";
import { Modal } from "@/components/ui/modal";
import type { FichaPaciente } from "@/lib/asistencial/dispensacion";
import { enviar } from "@/lib/client-api";
import { formatRut } from "@/lib/user-input";
import {
  etiquetaRecetaAsistencial,
  recetaAsistencialSchema,
  tiposRecetaAsistencial,
} from "@/lib/validation/dispensacion";
import { hoyChile } from "@/lib/validation/recetas";
import styles from "./dispensacion.module.css";

type Props = {
  ficha: FichaPaciente;
  programa: FichaPaciente["programas"][number];
  onClose: () => void;
  onSaved: (id: number) => Promise<void>;
};

export function NuevaReceta({ ficha, programa, onClose, onSaved }: Props) {
  const [prescriptor, setPrescriptor] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");

  async function guardar(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (ocupado) return;
    const form = new FormData(event.currentTarget);
    const parsed = recetaAsistencialSchema.safeParse({
      ...Object.fromEntries(form),
      pacienteRut: ficha.rut,
      programaId: programa.id,
      lineas: programa.medicamentos.flatMap(({ id }) => {
        const prescrita = Number(form.get(`cantidad-${id}`));
        return prescrita
          ? [
              {
                medicamentoId: id,
                prescrita,
                indicacion: form.get(`indicacion-${id}`),
              },
            ]
          : [];
      }),
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0].message);
      return;
    }
    setError("");
    setOcupado(true);
    try {
      const { id } = await enviar<{ id: number }>(
        "/api/asistencial/recetas",
        "POST",
        parsed.data,
      );
      await onSaved(id);
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "No se pudo guardar la receta.",
      );
    } finally {
      setOcupado(false);
    }
  }

  return (
    <Modal
      open
      onOpenChange={(abierto) => !abierto && !ocupado && onClose()}
      title="Registrar receta"
      description={`${ficha.nombre} · ${programa.nombre}`}
    >
      <form onSubmit={guardar}>
        <fieldset className={styles.grupo} disabled={ocupado}>
          <legend>Datos de la receta</legend>
          <label>
            Identificador de la receta
            <input name="folio" required maxLength={40} />
          </label>
          <label>
            Tipo de tratamiento
            <select name="tipo">
              {tiposRecetaAsistencial.map((tipo) => (
                <option key={tipo} value={tipo}>
                  {etiquetaRecetaAsistencial[tipo]}
                </option>
              ))}
            </select>
          </label>
          <label>
            RUT del prescriptor
            <input
              name="medicoRut"
              value={prescriptor}
              onChange={(e) => setPrescriptor(formatRut(e.target.value))}
              required
            />
          </label>
          <label>
            Nombre del prescriptor
            <input name="medicoNombre" required maxLength={120} />
          </label>
          <label>
            Fecha de emisión
            <input
              name="emitidaEn"
              type="date"
              required
              max={hoyChile()}
              defaultValue={hoyChile()}
            />
          </label>
          <label>
            Vigente hasta
            <input name="vigenteHasta" type="date" required min={hoyChile()} />
          </label>
          <small>
            Transcribe el último día autorizado. En continuidad, la cuota del
            programa se verifica cada mes.
          </small>
        </fieldset>
        <fieldset className={styles.grupo} disabled={ocupado}>
          <legend>Medicamentos prescritos</legend>
          <small>
            Completa cantidad e indicación para los medicamentos que figuran en
            la receta.
          </small>
          {programa.medicamentos.map((m) => (
            <div className={styles.lineaReceta} key={m.id}>
              <b>{m.nombre}</b>
              <label>
                Cantidad prescrita
                <input
                  name={`cantidad-${m.id}`}
                  type="number"
                  min={1}
                  max={10000}
                />
              </label>
              <label>
                Indicación
                <input name={`indicacion-${m.id}`} maxLength={300} />
              </label>
            </div>
          ))}
        </fieldset>
        {error && (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}
        <button type="submit" className="pos-charge" disabled={ocupado}>
          Guardar receta
        </button>
      </form>
    </Modal>
  );
}
