import { z } from "zod";
import { idRegistro } from "@/lib/types/auditoria";

export const estadosRam = {
  REGISTRADA: "Registrada",
  EN_REVISION: "En revisión",
  LISTA: "Lista para notificar",
  NOTIFICADA: "Notificada en simulación",
  CERRADA: "Cerrada",
} as const;

export const seriedadRam = {
  POR_EVALUAR: "Por evaluar",
  NO_SERIA: "No seria",
  SERIA: "Seria",
} as const;

const fechaHora = z.iso.datetime({ offset: true });
export const datosRam = z
  .object({
    sucursalId: idRegistro.optional(),
    medicamentoId: idRegistro,
    numeroLote: z.string().trim().max(100).default(""),
    operacionId: idRegistro.optional(),
    detalleId: idRegistro.optional(),
    pacienteRef: z.string().trim().min(1).max(100),
    observadaEn: fechaHora,
    conocidaEn: fechaHora,
    administradaEn: fechaHora.optional(),
    reaccion: z.string().trim().min(5).max(2000),
    seriedad: z.enum(seriedadRamKeys()),
    evolucion: z.string().trim().max(2000).default(""),
  })
  .superRefine((datos, ctx) => {
    if (datos.detalleId && !datos.operacionId)
      ctx.addIssue({
        code: "custom",
        path: ["detalleId"],
        message: "Indica la operación a la que pertenece el detalle.",
      });
    if (Date.parse(datos.conocidaEn) < Date.parse(datos.observadaEn))
      ctx.addIssue({
        code: "custom",
        path: ["conocidaEn"],
        message:
          "La fecha en que se conoció el caso debe ser posterior o igual al inicio de la reacción.",
      });
    if (
      datos.administradaEn &&
      Date.parse(datos.administradaEn) > Date.parse(datos.observadaEn)
    )
      ctx.addIssue({
        code: "custom",
        path: ["administradaEn"],
        message:
          "Revisa la relación entre la administración y el inicio de la reacción.",
      });
  });

function seriedadRamKeys() {
  return ["POR_EVALUAR", "NO_SERIA", "SERIA"] as const;
}

const version = z.number().int().positive();
const nota = z.string().trim().min(3).max(2000);
export const cambioRam = z.discriminatedUnion("accion", [
  z.object({ accion: z.literal("EDITAR"), version, datos: datosRam }),
  z.object({ accion: z.literal("ASIGNAR"), version, referenteId: idRegistro }),
  z.object({ accion: z.literal("SEGUIMIENTO"), version, nota }),
  z.object({ accion: z.literal("LISTA"), version }),
  z.object({
    accion: z.literal("NOTIFICAR"),
    version,
    folio: z
      .string()
      .trim()
      .toUpperCase()
      .regex(
        /^SIM-[A-Z0-9-]{3,60}$/,
        "Usa un folio de simulación que comience con SIM-.",
      )
      .optional(),
    adjuntoId: z.uuid().optional(),
  }),
  z.object({ accion: z.literal("CERRAR"), version, nota }),
]);

export type DatosRam = z.input<typeof datosRam>;
export type CambioRam = z.infer<typeof cambioRam>;
