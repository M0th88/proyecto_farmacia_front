import { z } from "zod";
import { lecturaFrioSchema } from "@/lib/types/cadena-de-frio";
import { rutError } from "@/lib/validation/user-fields";

/**
 * Reglas de la dispensación asistencial (CESFAM). Los valores son parámetros
 * del simulador y se pueden ajustar con la Dirección de Carrera.
 */
export const VIGENCIA_RECETA_DIAS = 180;
export const etiquetaTipoPrograma = {
  GES: "GES / AUGE",
  CRONICO: "Crónicos",
  OTRO: "Otro programa",
} as const;
export const parentescos = [
  "Padre",
  "Madre",
  "Hijo/a",
  "Cónyuge o pareja",
  "Hermano/a",
  "Cuidador/a",
  "Otro",
] as const;

export const tiposRecetaAsistencial = ["AGUDA", "CONTINUIDAD"] as const;
export const etiquetaRecetaAsistencial = {
  AGUDA: "Tratamiento agudo",
  CONTINUIDAD: "Tratamiento de continuidad",
} as const;
export const motivosPendienteAsistencial = [
  "FALTA_STOCK",
  "RECHAZO_PACIENTE",
  "REVISION_TECNICA",
  "OTRO",
] as const;
export const etiquetaMotivoPendiente = {
  FALTA_STOCK: "Falta de stock",
  RECHAZO_PACIENTE: "Rechazo del paciente",
  REVISION_TECNICA: "Revisión técnica",
  OTRO: "Otro motivo",
} as const;

export const rutSchema = (campo: string) =>
  z
    .string()
    .trim()
    .superRefine((value, ctx) => {
      const error = rutError(value);
      if (error)
        ctx.addIssue({ code: "custom", message: `${campo}: ${error}` });
    })
    .transform((v) => v.toUpperCase());
const nombre = (campo: string) =>
  z
    .string()
    .trim()
    .min(3, `Ingresa el nombre ${campo}.`)
    .max(120, `El nombre ${campo} es demasiado largo.`);

const datosEntrega = z.object({
  claveOperacion: z.uuid(),
  pendienteId: z.int32().positive().optional(),
  pacienteRut: rutSchema("RUT del paciente"),
  retira: z
    .object({
      rut: rutSchema("RUT de quien retira"),
      nombre: nombre("de quien retira"),
      parentesco: z.enum(parentescos, "Indica el parentesco."),
    })
    .optional(),
  observaciones: z.string().trim().max(300).default(""),
});

const prescriptor = {
  medicoRut: rutSchema("RUT del prescriptor"),
  medicoNombre: nombre("del prescriptor"),
};

export const dispensacionSchema = datosEntrega.extend({
  programaId: z.number().int().positive("Selecciona el programa."),
  receta: z.object({
    folio: z.string().trim().max(40).default(""),
    ...prescriptor,
    fecha: z.iso.date("Ingresa la fecha de la receta."),
  }),
  items: z
    .array(
      z
        .object({
          medicamentoId: z.number().int().positive(),
          cantidad: z
            .number()
            .int("Las cantidades deben ser enteras.")
            .positive("Las cantidades deben ser mayores que cero.")
            .max(10_000),
          entregar: z.number().int().min(0).max(10_000).optional(),
          prescrita: z.number().int().min(1).max(100_000).optional(),
          indicacion: z.string().trim().max(240).optional(),
        })
        .refine(
          ({ cantidad, entregar }) =>
            entregar === undefined || entregar <= cantidad,
          "La entrega no puede superar la cantidad solicitada.",
        )
        .refine(
          ({ cantidad, prescrita }) =>
            prescrita === undefined || cantidad <= prescrita,
          "La cantidad solicitada no puede superar la prescrita.",
        ),
    )
    .min(1, "Agrega al menos un medicamento.")
    .max(30),
});
export type DispensacionInput = z.infer<typeof dispensacionSchema>;

function sinMedicamentosRepetidos(items: { medicamentoId: number }[]) {
  return new Set(items.map((item) => item.medicamentoId)).size === items.length;
}

export const recetaAsistencialSchema = z
  .object({
    pacienteRut: rutSchema("RUT del paciente"),
    programaId: z.number().int().positive("Selecciona el programa."),
    folio: z
      .string()
      .trim()
      .min(1, "Ingresa el identificador de la receta.")
      .max(40)
      .toUpperCase(),
    ...prescriptor,
    tipo: z.enum(tiposRecetaAsistencial),
    emitidaEn: z.iso.date("Ingresa la fecha de emisión."),
    vigenteHasta: z.iso.date("Ingresa el último día de vigencia indicado."),
    lineas: z
      .array(
        z.object({
          medicamentoId: z.number().int().positive(),
          prescrita: z
            .number()
            .int()
            .positive("Ingresa la cantidad prescrita.")
            .max(10_000),
          indicacion: z
            .string()
            .trim()
            .min(1, "Transcribe la indicación de cada medicamento.")
            .max(300),
        }),
      )
      .min(1, "Agrega al menos un medicamento.")
      .max(30)
      .refine(sinMedicamentosRepetidos, "Hay medicamentos repetidos."),
  })
  .refine((v) => v.vigenteHasta >= v.emitidaEn, {
    path: ["vigenteHasta"],
    message:
      "El último día de vigencia debe ser igual o posterior a la emisión.",
  });
export type RecetaAsistencialInput = z.infer<typeof recetaAsistencialSchema>;

export const solicitudDispensacionSchema = datosEntrega.extend({
  recetaId: z.number().int().positive("Selecciona una receta."),
  controlada: z.boolean().optional(),
  items: z
    .array(
      z
        .object({
          medicamentoId: z.number().int().positive(),
          solicitada: z.number().int().positive().max(10_000),
          cantidad: z.number().int().min(0).max(10_000),
          motivo: z.enum(motivosPendienteAsistencial).optional(),
          proximoPaso: z.string().trim().max(300).default(""),
        })
        .superRefine((v, ctx) => {
          if (v.cantidad > v.solicitada)
            ctx.addIssue({
              code: "custom",
              path: ["cantidad"],
              message: "La entrega supera la cantidad solicitada.",
            });
          if (v.cantidad < v.solicitada && (!v.motivo || !v.proximoPaso))
            ctx.addIssue({
              code: "custom",
              path: ["motivo"],
              message:
                "Indica el motivo y el próximo paso para cada pendiente.",
            });
        }),
    )
    .min(1, "Indica las unidades solicitadas de al menos un medicamento.")
    .max(30)
    .refine(sinMedicamentosRepetidos, "Hay medicamentos repetidos."),
});
export type SolicitudDispensacionInput = z.infer<
  typeof solicitudDispensacionSchema
>;

export function problemaVigenciaAsistencial(
  emitidaEn: string,
  vigenteHasta: string,
  hoy: string,
) {
  if (emitidaEn > hoy)
    return "La emisión de la receta no puede ser posterior a hoy.";
  if (vigenteHasta < hoy)
    return "La receta está vencida. Revisa el pendiente con el referente.";
  return null;
}

/** Problema de vigencia de la receta respecto de hoy (Chile), o null. */
export function problemaRecetaAsistencial(fecha: string, hoy: string) {
  if (fecha > hoy) return "La fecha de la receta no puede ser posterior a hoy.";
  const dias = (Date.parse(hoy) - Date.parse(fecha)) / 86_400_000;
  if (dias > VIGENCIA_RECETA_DIAS)
    return `La receta tiene más de ${VIGENCIA_RECETA_DIAS} días; solicita una nueva al médico.`;
  return null;
}

export const previsiones = [
  "FONASA",
  "ISAPRE",
  "CAPREDENA",
  "DIPRECA",
  "PARTICULAR",
] as const;
export const etiquetaPrevision: Record<(typeof previsiones)[number], string> = {
  FONASA: "Fonasa",
  ISAPRE: "Isapre",
  CAPREDENA: "Capredena",
  DIPRECA: "Dipreca",
  PARTICULAR: "Particular (sin previsión)",
};
export const tramosFonasa = ["A", "B", "C", "D"] as const;

/** Previsión obligatoria; el tramo solo se pide (y se exige) para Fonasa. */
export const previsionSchema = z
  .object({
    prevision: z.enum(previsiones, "Selecciona la previsión."),
    tramoFonasa: z.union([z.enum(tramosFonasa), z.literal("")]).default(""),
  })
  .superRefine((v, ctx) => {
    if (v.prevision === "FONASA" && !v.tramoFonasa)
      ctx.addIssue({
        code: "custom",
        path: ["tramoFonasa"],
        message: "Indica el tramo Fonasa (A, B, C o D).",
      });
  })
  .transform((v) => ({
    prevision: v.prevision,
    tramoFonasa: v.prevision === "FONASA" ? v.tramoFonasa : "",
  }));

/** Texto corto de la previsión, por ejemplo «Fonasa tramo B». */
export function textoPrevision(prevision: string | null, tramo: string | null) {
  if (!prevision) return "Previsión sin registrar";
  const base =
    etiquetaPrevision[prevision as (typeof previsiones)[number]] ?? prevision;
  return prevision === "FONASA" && tramo ? `${base} tramo ${tramo}` : base;
}

export const pacienteSchema = z
  .object({
    rut: rutSchema("RUT"),
    nombre: nombre("del paciente"),
    fechaNacimiento: z.union([z.iso.date(), z.literal("")]).default(""),
    telefono: z.string().trim().max(20).default(""),
    direccion: z.string().trim().max(160).default(""),
  })
  .and(previsionSchema);

export const inscripcionSchema = z.object({
  pacienteId: z.number().int().positive(),
  programaId: z.number().int().positive("Selecciona el programa."),
  activo: z.boolean().default(true),
});

export const remesaSchema = z.object({
  guia: z
    .string()
    .trim()
    .min(1, "Ingresa el número de guía de despacho.")
    .max(40),
  proveedor: z.string().trim().min(2).max(60).default("CENABAST"),
  observaciones: z.string().trim().max(300).default(""),
  items: z
    .array(
      z.object({
        medicamentoId: z.number().int().positive("Selecciona el medicamento."),
        numeroLote: z
          .string()
          .trim()
          .min(1, "Ingresa el número de lote.")
          .max(60),
        fechaVencimiento: z.iso.date("Ingresa el vencimiento."),
        cantidad: z
          .number()
          .int()
          .positive("La cantidad debe ser mayor que 0.")
          .max(1_000_000),
        ubicacionId: z.number().int().positive("Selecciona la ubicación."),
        lecturaFrio: lecturaFrioSchema.optional(),
      }),
    )
    .min(1, "Agrega al menos un lote.")
    .max(100),
});
export type RemesaInput = z.infer<typeof remesaSchema>;
