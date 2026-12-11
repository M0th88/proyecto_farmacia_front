import { z } from "zod";
import { clasesControl } from "./controlados";

const id = z.number().int().positive().max(2_147_483_647);
const cantidad = z.number().int().positive().max(1_000_000);
const motivo = z.string().trim().min(3, "Ingresa un motivo.").max(300);
const referencia = z
  .string()
  .trim()
  .min(3, "Ingresa la referencia del respaldo.")
  .max(120);

export const operacionAsistencialSchema = z.discriminatedUnion("accion", [
  z.object({ accion: z.literal("RETIRAR"), loteId: id, referencia, motivo }),
  z.object({
    accion: z.literal("TRASLADAR"),
    stockId: id,
    destinoId: id,
    cantidad,
    motivo,
    claveOperacion: z.uuid(),
  }),
  z.object({
    accion: z.literal("CORREGIR"),
    detalleId: id,
    cantidad,
    motivo,
    destino: z.enum(["REINGRESO", "CUARENTENA"]),
    claveOperacion: z.uuid(),
  }),
  z.object({
    accion: z.literal("CLASIFICAR"),
    medicamentoId: id,
    clase: z.enum(clasesControl).exclude(["PENDIENTE"]),
    referencia,
  }),
  z.object({
    accion: z.literal("REVISAR"),
    recetaId: id,
    medicamentoId: id,
    documento: z.enum(["RECETA_RETENIDA", "RECETA_CHEQUE"]),
    referencia,
  }),
]);
export type OperacionAsistencial = z.infer<typeof operacionAsistencialSchema>;

export function requiereClasificacion(condicion: string, clase: string) {
  return (
    condicion === "SIN_CLASIFICAR" ||
    (condicion === "RECETA_RETENIDA" && clase === "PENDIENTE") ||
    (condicion === "RECETA_CHEQUE" &&
      !["PSICOTROPICO", "ESTUPEFACIENTE"].includes(clase))
  );
}
