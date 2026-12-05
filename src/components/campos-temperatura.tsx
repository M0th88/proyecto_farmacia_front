"use client";

import styles from "./gestion.module.css";

export type BorradorTemperatura = {
  minima: string;
  maxima: string;
  fecha: string;
  referencia: string;
};

export const temperaturaVacia: BorradorTemperatura = {
  minima: "",
  maxima: "",
  fecha: "",
  referencia: "",
};

export function prepararTemperatura(value: BorradorTemperatura) {
  if (!Object.values(value).some((campo) => campo.trim())) return undefined;
  const fecha = new Date(value.fecha);
  return {
    minima: value.minima.trim() ? Number(value.minima) : Number.NaN,
    maxima: value.maxima.trim() ? Number(value.maxima) : Number.NaN,
    observadaEn: Number.isNaN(fecha.getTime()) ? "" : fecha.toISOString(),
    referencia: value.referencia,
  };
}

export function CamposTemperatura({
  value,
  onChange,
  titulo = "Temperatura de recepción",
  requerida = false,
}: {
  value: BorradorTemperatura;
  onChange: (value: BorradorTemperatura) => void;
  titulo?: string;
  requerida?: boolean;
}) {
  return (
    <fieldset className={styles.linea}>
      <legend>{titulo}</legend>
      <div className={styles.lineaCampos}>
        <label>
          Mínima (°C)
          <input
            type="number"
            step="any"
            min={-100}
            max={100}
            required={requerida}
            value={value.minima}
            onChange={(e) => onChange({ ...value, minima: e.target.value })}
          />
        </label>
        <label>
          Máxima (°C)
          <input
            type="number"
            step="any"
            min={-100}
            max={100}
            required={requerida}
            value={value.maxima}
            onChange={(e) => onChange({ ...value, maxima: e.target.value })}
          />
        </label>
        <label>
          Fecha y hora de lectura
          <input
            type="datetime-local"
            step={1}
            required={requerida}
            value={value.fecha}
            onChange={(e) => onChange({ ...value, fecha: e.target.value })}
          />
        </label>
        <label className={styles.lineaComentarios}>
          Comentarios Adicionales (Opcional)
          <textarea
            rows={3}
            maxLength={180}
            value={value.referencia}
            onChange={(e) => onChange({ ...value, referencia: e.target.value })}
          />
        </label>
      </div>
    </fieldset>
  );
}
