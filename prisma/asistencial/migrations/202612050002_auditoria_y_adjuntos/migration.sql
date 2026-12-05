BEGIN;

CREATE TABLE "EventoAuditoria" (
  "id" SERIAL PRIMARY KEY,
  "establecimiento" TEXT NOT NULL CHECK ("establecimiento" IN ('privada', 'asistencial')),
  "sucursalId" INTEGER,
  "actorId" INTEGER NOT NULL,
  "accion" TEXT NOT NULL,
  "entidad" TEXT NOT NULL,
  "entidadId" TEXT,
  "resultado" TEXT NOT NULL CHECK ("resultado" IN ('PERMITIDO', 'DENEGADO', 'NO_ENCONTRADO')),
  "motivo" TEXT NOT NULL,
  "correlacion" UUID NOT NULL,
  "datos" JSONB,
  "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "revisarDesde" TIMESTAMP(3) NOT NULL
);
CREATE INDEX "EventoAuditoria_sucursalId_id_idx" ON "EventoAuditoria"("sucursalId", "id");
CREATE INDEX "EventoAuditoria_entidad_entidadId_id_idx" ON "EventoAuditoria"("entidad", "entidadId", "id");
CREATE INDEX "EventoAuditoria_correlacion_idx" ON "EventoAuditoria"("correlacion");
CREATE INDEX "EventoAuditoria_revisarDesde_idx" ON "EventoAuditoria"("revisarDesde");

CREATE FUNCTION bloquear_mutacion_auditoria() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'La bitácora es de solo adición' USING ERRCODE = '42501';
END;
$$;
CREATE TRIGGER evento_auditoria_solo_adicion
  BEFORE UPDATE OR DELETE OR TRUNCATE ON "EventoAuditoria"
  FOR EACH STATEMENT EXECUTE FUNCTION bloquear_mutacion_auditoria();

CREATE TABLE "AdjuntoPrivado" (
  "id" UUID PRIMARY KEY,
  "tipo" TEXT NOT NULL CHECK ("tipo" IN ('FICHA_CLINICA', 'RECETA', 'INCIDENTE_FRIO', 'LIBRO_CONTROLADOS')),
  "entidadId" INTEGER NOT NULL,
  "sucursalId" INTEGER,
  "mime" TEXT NOT NULL CHECK ("mime" IN ('application/pdf', 'image/png', 'image/jpeg')),
  "tamano" INTEGER NOT NULL CHECK ("tamano" BETWEEN 1 AND 5242880),
  "contenido" BYTEA NOT NULL,
  "creadoPor" INTEGER NOT NULL,
  "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "revisarDesde" TIMESTAMP(3) NOT NULL,
  CHECK (octet_length("contenido") = "tamano")
);
CREATE INDEX "AdjuntoPrivado_tipo_entidadId_creadoEn_idx" ON "AdjuntoPrivado"("tipo", "entidadId", "creadoEn");
CREATE INDEX "AdjuntoPrivado_revisarDesde_idx" ON "AdjuntoPrivado"("revisarDesde");

COMMIT;
