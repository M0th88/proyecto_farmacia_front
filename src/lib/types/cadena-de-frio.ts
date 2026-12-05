import { z } from "zod";

const id = z.number().int().positive().max(2_147_483_647);
const grados = z.number().finite().min(-100).max(100);
const intervalo = { minima: grados, maxima: grados };
const respaldo = z
  .string()
  .trim()
  .min(3, "Indica una referencia de respaldo.")
  .max(180);
const motivo = z.string().trim().min(5, "Describe el motivo.").max(500);

export const lecturaFrioSchema = z
  .object({
    ...intervalo,
    observadaEn: z.iso.datetime(),
    referencia: z.string().trim().max(180).default(""),
  })
  .refine(
    ({ minima, maxima }) => minima <= maxima,
    "La temperatura mínima debe ser menor o igual a la máxima.",
  );
export type LecturaFrioInput = z.infer<typeof lecturaFrioSchema>;

const equipo = z
  .object({
    accion: z.literal("EQUIPO"),
    ubicacionId: id.optional(),
    nuevaUbicacion: z.string().trim().min(2).max(100).optional(),
    nombre: z.string().trim().min(2).max(100),
    ...intervalo,
  })
  .refine(
    ({ minima, maxima }) => minima < maxima,
    "El rango del equipo debe ser creciente.",
  )
  .refine(
    ({ ubicacionId, nuevaUbicacion }) => !!ubicacionId !== !!nuevaUbicacion,
    "Selecciona o crea una ubicación.",
  );

const producto = z
  .object({
    accion: z.literal("PRODUCTO"),
    medicamentoId: id,
    ...intervalo,
    referencia: respaldo,
  })
  .refine(
    ({ minima, maxima }) => minima < maxima,
    "El rango del producto debe ser creciente.",
  );

export const cadenaFrioSchema = z.discriminatedUnion("accion", [
  equipo,
  producto,
  z.object({
    accion: z.literal("LECTURA"),
    equipoId: id,
    clave: z.uuid(),
    lectura: lecturaFrioSchema,
  }),
  z.object({
    accion: z.literal("DECISION"),
    incidenteId: id,
    clave: z.uuid(),
    decision: z.enum(["MANTENER", "LIBERAR", "BAJA"]),
    motivo,
    respaldo,
  }),
]);
export type ComandoFrio = z.infer<typeof cadenaFrioSchema>;

export type RangoFrio = { minima: number; maxima: number };
export const fueraDeRango = (lectura: RangoFrio, rango: RangoFrio) =>
  lectura.minima < rango.minima || lectura.maxima > rango.maxima;

export function rangoDelProducto(producto: {
  frioMinimo: number | null;
  frioMaximo: number | null;
}): RangoFrio | null {
  return typeof producto.frioMinimo !== "number" ||
    typeof producto.frioMaximo !== "number"
    ? null
    : { minima: producto.frioMinimo, maxima: producto.frioMaximo };
}
