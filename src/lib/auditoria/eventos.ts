import "server-only";
import { randomUUID } from "node:crypto";
import type { Prisma } from "@/generated/privada/client";
import type { Pharmacy } from "@/lib/auth/pharmacies";
import type { PharmacyDb } from "@/lib/db/pharmacy-db";
import {
  type accionesAuditoria,
  conservacion,
  type entidadesAuditoria,
  type motivosAuditoria,
  type resultadosAuditoria,
  type TipoAdjunto,
} from "@/lib/types/auditoria";

export function fechaRevision(
  tipo: keyof typeof conservacion,
  fecha = new Date(),
) {
  const limite = new Date(fecha);
  limite.setUTCFullYear(fecha.getUTCFullYear() + conservacion[tipo].anos);
  return limite;
}

export type Evento = {
  accion: (typeof accionesAuditoria)[number];
  entidad: (typeof entidadesAuditoria)[number];
  entidadId?: string | number;
  motivo: (typeof motivosAuditoria)[number];
  resultado?: (typeof resultadosAuditoria)[number];
  sucursalId?: number | null;
  correlacion?: string;
  datos?: {
    cantidad?: number;
    formato?: "pdf" | "xlsx";
    tipoAdjunto?: TipoAdjunto;
    registroId?: number;
    registros?: number[];
    clasificacion?: string;
    rolAnterior?: number;
    rolActual?: number;
    activoAnterior?: boolean;
    activoActual?: boolean;
    sucursalAnterior?: number | null;
    sucursalActual?: number | null;
    permisosAgregados?: string[];
    permisosRetirados?: string[];
  };
};

export function registrarEvento(
  db:
    | Pick<PharmacyDb, "eventoAuditoria">
    | Pick<Prisma.TransactionClient, "eventoAuditoria">,
  establecimiento: Pharmacy,
  actorId: number,
  evento: Evento,
) {
  const bitacora = db.eventoAuditoria as PharmacyDb["eventoAuditoria"];
  return bitacora.create({
    data: {
      ...evento,
      entidadId:
        evento.entidadId === undefined ? null : String(evento.entidadId),
      correlacion: evento.correlacion ?? randomUUID(),
      resultado: evento.resultado ?? "PERMITIDO",
      establecimiento,
      actorId,
      revisarDesde: fechaRevision("AUDITORIA"),
    },
    select: { id: true },
  });
}
