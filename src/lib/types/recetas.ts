import type { TipoReceta } from "@/lib/validation/recetas";

export type RecetaPos = {
  id: number;
  tipo: TipoReceta;
  pacienteRut: string;
  folio: string | null;
  vigenteHasta: string;
  permiteParcial: boolean;
  lineas: {
    medicamentoId: number;
    presentacion: string;
    cantidadPrescrita: number;
    cantidadDispensada: number;
  }[];
};
