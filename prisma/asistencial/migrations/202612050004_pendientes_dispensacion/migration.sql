BEGIN;

ALTER TABLE "Dispensacion" ADD COLUMN "pendienteId" INTEGER;

ALTER TABLE "Dispensacion" ADD CONSTRAINT "Dispensacion_pendienteId_fkey"
  FOREIGN KEY ("pendienteId") REFERENCES "Dispensacion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE INDEX "Dispensacion_pendienteId_idx" ON "Dispensacion"("pendienteId");

CREATE TABLE "DispensacionSolicitud" (
  "dispensacionId" INTEGER NOT NULL,
  "medicamentoId" INTEGER NOT NULL,
  "solicitada" INTEGER NOT NULL,
  "pendiente" INTEGER NOT NULL,
  CONSTRAINT "DispensacionSolicitud_pkey" PRIMARY KEY ("dispensacionId", "medicamentoId"),
  CONSTRAINT "DispensacionSolicitud_saldo_check" CHECK ("solicitada" > 0 AND "pendiente" BETWEEN 0 AND "solicitada"),
  CONSTRAINT "DispensacionSolicitud_dispensacionId_fkey" FOREIGN KEY ("dispensacionId") REFERENCES "Dispensacion"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "DispensacionSolicitud_medicamentoId_fkey" FOREIGN KEY ("medicamentoId") REFERENCES "Medicamento"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

COMMIT;
