import { z } from "zod";

export const accionesAuditoria = [
  "CONSULTAR",
  "EXPORTAR",
  "DESCARGAR",
  "ADJUNTAR",
  "CREAR",
  "ACTUALIZAR",
  "ELIMINAR",
  "DECIDIR",
  "FIRMAR",
] as const;
export const entidadesAuditoria = [
  "AUDITORIA",
  "PACIENTE",
  "DISPENSACION",
  "RECETA",
  "VENTA",
  "REPORTE",
  "ADJUNTO",
  "ROL",
  "USUARIO",
  "CADENA_FRIO",
  "CUARENTENA",
  "REVISION_INVENTARIO",
  "LIBRO_CONTROLADOS",
  "CASO_RAM",
  "CONTINGENCIA",
] as const;
export const resultadosAuditoria = [
  "PERMITIDO",
  "DENEGADO",
  "NO_ENCONTRADO",
] as const;
export const motivosAuditoria = [
  "FICHA",
  "LISTADO",
  "HISTORIAL",
  "COMPROBANTE",
  "EXPORTACION",
  "DOCUMENTO",
  "PERMISO",
  "ALCANCE",
  "ADMINISTRACION",
  "ENTREGA",
  "ENTREGA_PARCIAL",
  "ENTREGA_PENDIENTE",
  "SIN_STOCK",
  "REVISION",
  "CONCILIACION",
  "APROBACION",
  "RECHAZO",
  "LIBERACION",
  "BAJA",
  "MANTENER",
  "ANULACION",
  "FIRMA",
  "CLASIFICACION",
  "APERTURA",
  "SEGUIMIENTO",
  "NOTIFICACION_SIMULADA",
  "CIERRE",
] as const;

export const tiposAdjunto = [
  "FICHA_CLINICA",
  "RECETA",
  "INCIDENTE_FRIO",
  "LIBRO_CONTROLADOS",
  "CASO_RAM",
] as const;
export type TipoAdjunto = (typeof tiposAdjunto)[number];
export const categoriaAdjunto = z.enum(tiposAdjunto);
export const idRegistro = z.number().int().min(1).max(2_147_483_647);
export const consultaAdjunto = z.object({
  tipo: categoriaAdjunto,
  entidadId: z.coerce.number().pipe(idRegistro),
});
export const limiteAdjunto = 5 * 1024 * 1024;
export const formatosAdjunto = [
  "application/pdf",
  "image/jpeg",
  "image/png",
] as const;
export const extensionAdjunto = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
} as const;
export const conservacion = {
  FICHA_CLINICA: { etiqueta: "Ficha clínica", anos: 15 },
  RECETA: { etiqueta: "Receta", anos: 2 },
  INCIDENTE_FRIO: { etiqueta: "Respaldo de cadena de frío", anos: 5 },
  LIBRO_CONTROLADOS: { etiqueta: "Respaldo del libro", anos: 5 },
  CASO_RAM: { etiqueta: "Evidencia de farmacovigilancia", anos: 5 },
  AUDITORIA: { etiqueta: "Bitácora", anos: 2 },
} as const;
