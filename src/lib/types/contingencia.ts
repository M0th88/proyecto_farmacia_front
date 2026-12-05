import type { Pharmacy } from "@/lib/auth/pharmacies";

const inicio = [
  "folio",
  "fecha_hora",
  "medicamento_id",
  "ubicacion_id",
  "lote",
  "cantidad",
  "operacion_existente",
] as const;
export const columnasContingencia = {
  privada: [
    ...inicio,
    "sucursal_id",
    "pago",
    "total",
    "recibido",
    "descuento",
    "recetas",
    "motivo_fefo",
  ],
  asistencial: [
    ...inicio,
    "paciente_rut",
    "programa_id",
    "receta_fecha",
    "receta_folio",
    "medico_rut",
    "medico_nombre",
    "retira_rut",
    "retira_nombre",
    "retira_parentesco",
  ],
} as const;

export function plantillaContingencia(farmacia: Pharmacy) {
  return `\uFEFF${columnasContingencia[farmacia].join(";")}\r\n`;
}

export type ResultadoContingencia = {
  clave: string;
  folio: string;
  sucursalId: number | null;
  estado: "POR_CONCILIAR" | "CONCILIADA" | "REGISTRADA" | "REVISAR";
  mensaje: string;
  operacionId?: number;
};
