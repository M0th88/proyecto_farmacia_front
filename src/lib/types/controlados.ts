import { z } from "zod";

export const clasesControl = [
  "PENDIENTE",
  "NO_CONTROLADO",
  "PSICOTROPICO",
  "ESTUPEFACIENTE",
] as const;

export const etiquetaControl = {
  PENDIENTE: "Pendiente de revisión",
  NO_CONTROLADO: "Sin control legal",
  PSICOTROPICO: "Psicotrópico",
  ESTUPEFACIENTE: "Estupefaciente",
} as const;

export const etiquetasLibro = {
  APERTURA: "Apertura",
  ENTRADA: "Entrada",
  SALIDA: "Salida",
  AJUSTE: "Corrección",
  DESTRUCCION: "Destrucción",
  ROBO: "Robo",
  PERDIDA: "Pérdida",
} as const;

export const leyendaSimulacion = "Simulación — Sin validez oficial";
export const clasesFiscalizadas = ["PSICOTROPICO", "ESTUPEFACIENTE"] as const;
export const esFiscalizado = (clase: string) =>
  clase === "PSICOTROPICO" || clase === "ESTUPEFACIENTE";
export const tipoDelta = (
  tipo: keyof typeof etiquetasLibro,
  cantidad: number,
) =>
  ["SALIDA", "DESTRUCCION", "ROBO", "PERDIDA"].includes(tipo)
    ? -cantidad
    : cantidad;

export const idLibro = z.number().int().positive().max(2_147_483_647);
const baseMovimiento = {
  sucursalId: idLibro,
  medicamentoId: idLibro,
  claveOperacion: z.uuid(),
  detalle: z
    .string()
    .trim()
    .min(5, "Describe el motivo de la operación.")
    .max(300),
};
const unidades = z.number().int().positive().max(1_000_000);
export const movimientoLibroSchema = z.discriminatedUnion("tipo", [
  z.object({
    ...baseMovimiento,
    tipo: z.literal("APERTURA"),
    cantidad: z.number().int().min(0).max(2_147_483_647),
  }),
  z.object({
    ...baseMovimiento,
    tipo: z.literal("AJUSTE"),
    cantidad: z
      .number()
      .int()
      .min(-1_000_000)
      .max(1_000_000)
      .refine((n) => n !== 0),
  }),
  z.object({
    ...baseMovimiento,
    tipo: z.enum(["DESTRUCCION", "ROBO", "PERDIDA"]),
    cantidad: unidades,
    stockId: idLibro,
    referencia: z
      .string()
      .trim()
      .min(1, "Ingresa la referencia del respaldo.")
      .max(120),
  }),
]);

export const clasificacionControlSchema = z.object({
  medicamentoId: idLibro,
  clase: z.enum(clasesControl),
  fuente: z
    .string()
    .trim()
    .min(3, "Indica la fuente o motivo de la revisión.")
    .max(200),
});
