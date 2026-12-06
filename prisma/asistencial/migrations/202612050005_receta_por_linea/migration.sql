BEGIN;

ALTER TABLE "DispensacionSolicitud"
  ADD COLUMN "prescrita" INTEGER,
  ADD COLUMN "indicacion" TEXT,
  ADD COLUMN "saldoComprobante" INTEGER,
  ADD CONSTRAINT "DispensacionSolicitud_receta_check"
    CHECK (("prescrita" IS NULL OR "prescrita" > 0) AND
           ("saldoComprobante" IS NULL OR "saldoComprobante" >= 0));

COMMIT;
