BEGIN;

CREATE TYPE "TipoRecetaAsistencial" AS ENUM ('AGUDA', 'CONTINUIDAD');
CREATE TYPE "MotivoPendienteAsistencial" AS ENUM ('FALTA_STOCK', 'RECHAZO_PACIENTE', 'REVISION_TECNICA', 'OTRO');

CREATE TABLE "RecetaAsistencial" (
  "id" SERIAL PRIMARY KEY,
  "pacienteId" INTEGER NOT NULL REFERENCES "Paciente"(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  "programaId" INTEGER NOT NULL REFERENCES "ProgramaSalud"(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  "folio" TEXT NOT NULL,
  "medicoRut" TEXT NOT NULL,
  "medicoNombre" TEXT NOT NULL,
  "tipo" "TipoRecetaAsistencial" NOT NULL,
  "emitidaEn" DATE NOT NULL,
  "vigenteHasta" DATE NOT NULL CHECK ("vigenteHasta" >= "emitidaEn"),
  "registradaPor" INTEGER NOT NULL,
  "creadaEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "RecetaAsistencial_pacienteId_folio_key" ON "RecetaAsistencial"("pacienteId", "folio");
CREATE INDEX "RecetaAsistencial_programaId_idx" ON "RecetaAsistencial"("programaId");

CREATE TABLE "RecetaAsistencialLinea" (
  "recetaId" INTEGER NOT NULL REFERENCES "RecetaAsistencial"(id) ON UPDATE CASCADE ON DELETE CASCADE,
  "medicamentoId" INTEGER NOT NULL REFERENCES "Medicamento"(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  "prescrita" INTEGER NOT NULL CHECK ("prescrita" > 0),
  "entregada" INTEGER NOT NULL DEFAULT 0 CHECK ("entregada" BETWEEN 0 AND "prescrita"),
  "indicacion" TEXT NOT NULL,
  "pendiente" INTEGER NOT NULL DEFAULT 0 CHECK ("pendiente" BETWEEN 0 AND "prescrita"),
  "motivo" "MotivoPendienteAsistencial",
  "proximoPaso" TEXT,
  "pendienteDesde" TIMESTAMP(3),
  "responsableId" INTEGER,
  "resueltoEn" TIMESTAMP(3),
  "resueltoPor" INTEGER,
  PRIMARY KEY ("recetaId", "medicamentoId"),
  CHECK ("pendiente" <= "prescrita" - "entregada"),
  CHECK ("pendiente" = 0 OR (
    "motivo" IS NOT NULL AND "proximoPaso" IS NOT NULL AND
    "pendienteDesde" IS NOT NULL AND "responsableId" IS NOT NULL
  ))
);
CREATE INDEX "RecetaAsistencialLinea_medicamentoId_idx" ON "RecetaAsistencialLinea"("medicamentoId");
CREATE INDEX "RecetaAsistencialLinea_pendiente_idx"
  ON "RecetaAsistencialLinea"("pendienteDesde", "recetaId", "medicamentoId");

ALTER TABLE "Dispensacion"
  ADD COLUMN "recetaId" INTEGER REFERENCES "RecetaAsistencial"(id) ON UPDATE CASCADE ON DELETE SET NULL,
  ADD COLUMN "huellaSolicitud" TEXT,
  ADD COLUMN IF NOT EXISTS "pendienteId" INTEGER REFERENCES "Dispensacion"(id) ON UPDATE CASCADE ON DELETE RESTRICT;
CREATE INDEX "Dispensacion_recetaId_idx" ON "Dispensacion"("recetaId");
CREATE INDEX IF NOT EXISTS "Dispensacion_pendienteId_idx" ON "Dispensacion"("pendienteId");

-- Algunos entornos ya guardaban cantidades e indicaciones en el comprobante.
-- Se conservan esos datos y los vínculos históricos sin reconstruir recetas.
CREATE TABLE IF NOT EXISTS "DispensacionSolicitud" (
  "dispensacionId" INTEGER NOT NULL REFERENCES "Dispensacion"(id) ON UPDATE CASCADE ON DELETE CASCADE,
  "medicamentoId" INTEGER NOT NULL REFERENCES "Medicamento"(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  "solicitada" INTEGER NOT NULL,
  "pendiente" INTEGER NOT NULL,
  PRIMARY KEY ("dispensacionId", "medicamentoId"),
  CHECK ("solicitada" > 0 AND "pendiente" BETWEEN 0 AND "solicitada")
);
ALTER TABLE "DispensacionSolicitud"
  ADD COLUMN IF NOT EXISTS "prescrita" INTEGER CHECK ("prescrita" > 0),
  ADD COLUMN IF NOT EXISTS "indicacion" TEXT,
  ADD COLUMN IF NOT EXISTS "saldoComprobante" INTEGER CHECK ("saldoComprobante" >= 0),
  ADD COLUMN "disponible" INTEGER CHECK ("disponible" >= 0),
  ADD COLUMN "motivo" "MotivoPendienteAsistencial",
  ADD COLUMN "proximoPaso" TEXT;
CREATE INDEX IF NOT EXISTS "DispensacionSolicitud_medicamentoId_idx" ON "DispensacionSolicitud"("medicamentoId");

COMMIT;
