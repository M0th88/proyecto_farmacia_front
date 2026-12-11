BEGIN;

CREATE TYPE "ControlLegalAsistencial" AS ENUM ('PENDIENTE','NO_CONTROLADO','PSICOTROPICO','ESTUPEFACIENTE');
CREATE TYPE "OrigenMovimientoAsistencial" AS ENUM ('REMESA','DISPENSACION','CONTINGENCIA','TRASLADO','AJUSTE','CUARENTENA','CADENA_FRIO','RETIRO_VENCIDO','CORRECCION_ENTREGA');
CREATE TYPE "DestinoCorreccionAsistencial" AS ENUM ('REINGRESO','CUARENTENA');

ALTER TABLE "Medicamento"
  ADD COLUMN "controlLegal" "ControlLegalAsistencial" NOT NULL DEFAULT 'PENDIENTE',
  ADD COLUMN "fuenteControl" TEXT;

CREATE TABLE "RetiroAsistencial" (
  "id" SERIAL PRIMARY KEY,
  "loteId" INTEGER NOT NULL REFERENCES "Lote"(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  "referencia" TEXT NOT NULL,
  "motivo" TEXT NOT NULL,
  "usuarioId" INTEGER NOT NULL,
  "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "RetiroAsistencial_loteId_key" ON "RetiroAsistencial"("loteId");

CREATE TABLE "RevisionControlAsistencial" (
  "id" SERIAL PRIMARY KEY,
  "recetaId" INTEGER NOT NULL,
  "medicamentoId" INTEGER NOT NULL,
  "documento" "CondicionVenta" NOT NULL CHECK ("documento" IN ('RECETA_RETENIDA','RECETA_CHEQUE')),
  "clase" "ControlLegalAsistencial" NOT NULL CHECK ("clase" IN ('PSICOTROPICO','ESTUPEFACIENTE')),
  "referencia" TEXT NOT NULL,
  "usuarioId" INTEGER NOT NULL,
  "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY ("recetaId", "medicamentoId") REFERENCES "RecetaAsistencialLinea"("recetaId", "medicamentoId") ON UPDATE CASCADE ON DELETE RESTRICT
);
CREATE UNIQUE INDEX "RevisionControlAsistencial_referencia_key" ON "RevisionControlAsistencial"("medicamentoId","documento","referencia");
CREATE INDEX "RevisionControlAsistencial_linea_idx" ON "RevisionControlAsistencial"("recetaId","medicamentoId","id");

ALTER TABLE "DispensacionDetalle"
  ADD COLUMN "cantidadCorregida" INTEGER NOT NULL DEFAULT 0 CHECK ("cantidadCorregida" BETWEEN 0 AND "cantidad"),
  ADD COLUMN "revisionControlId" INTEGER REFERENCES "RevisionControlAsistencial"(id) ON UPDATE CASCADE ON DELETE RESTRICT;
CREATE INDEX "DispensacionDetalle_loteId_idx" ON "DispensacionDetalle"("loteId");
CREATE INDEX "DispensacionDetalle_revisionControlId_idx" ON "DispensacionDetalle"("revisionControlId");
CREATE INDEX IF NOT EXISTS "RemesaDetalle_loteId_idx" ON "RemesaDetalle"("loteId");

CREATE TABLE "CorreccionDispensacion" (
  "id" SERIAL PRIMARY KEY,
  "detalleId" INTEGER NOT NULL REFERENCES "DispensacionDetalle"(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  "cantidad" INTEGER NOT NULL CHECK ("cantidad" > 0),
  "motivo" TEXT NOT NULL,
  "destino" "DestinoCorreccionAsistencial" NOT NULL,
  "usuarioId" INTEGER NOT NULL,
  "claveOperacion" TEXT NOT NULL,
  "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "casoId" INTEGER REFERENCES "CasoCuarentena"(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  CHECK (("destino" = 'CUARENTENA') = ("casoId" IS NOT NULL))
);
CREATE INDEX "CorreccionDispensacion_detalleId_idx" ON "CorreccionDispensacion"("detalleId");
CREATE UNIQUE INDEX "CorreccionDispensacion_claveOperacion_key" ON "CorreccionDispensacion"("claveOperacion");
CREATE UNIQUE INDEX "CorreccionDispensacion_casoId_key" ON "CorreccionDispensacion"("casoId");

ALTER TABLE "MovimientoStock"
  ADD COLUMN "origen" "OrigenMovimientoAsistencial",
  ADD COLUMN "ubicacionId" INTEGER,
  ADD COLUMN "destinoId" INTEGER,
  ADD COLUMN "ubicacionRotulo" TEXT,
  ADD COLUMN "destinoRotulo" TEXT,
  ADD COLUMN "usuarioId" INTEGER,
  ADD COLUMN "numeroLoteRotulo" TEXT,
  ADD COLUMN "vencimientoRotulo" DATE,
  ADD COLUMN "controlLegal" "ControlLegalAsistencial",
  ADD COLUMN "remesaDetalleId" INTEGER REFERENCES "RemesaDetalle"(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  ADD COLUMN "dispensacionDetalleId" INTEGER REFERENCES "DispensacionDetalle"(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  ADD COLUMN "correccionId" INTEGER REFERENCES "CorreccionDispensacion"(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  ADD COLUMN "claveOperacion" TEXT;
CREATE UNIQUE INDEX "MovimientoStock_claveOperacion_key" ON "MovimientoStock"("claveOperacion");
CREATE INDEX "MovimientoStock_controlLegal_id_idx" ON "MovimientoStock"("controlLegal","id");
CREATE INDEX "MovimientoStock_remesaDetalleId_idx" ON "MovimientoStock"("remesaDetalleId");
CREATE INDEX "MovimientoStock_dispensacionDetalleId_idx" ON "MovimientoStock"("dispensacionDetalleId");
CREATE INDEX "MovimientoStock_correccionId_idx" ON "MovimientoStock"("correccionId");

CREATE FUNCTION proteger_rotulo_asistencial() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (NEW."numeroLote", NEW."fechaVencimiento", NEW."medicamentoId")
     IS DISTINCT FROM (OLD."numeroLote", OLD."fechaVencimiento", OLD."medicamentoId")
     AND (
       EXISTS (SELECT FROM "MovimientoStock" WHERE "loteId" = OLD.id)
       OR EXISTS (SELECT FROM "RemesaDetalle" WHERE "loteId" = OLD.id)
       OR EXISTS (SELECT FROM "DispensacionDetalle" WHERE "loteId" = OLD.id)
       OR EXISTS (SELECT FROM "DetalleVenta" WHERE "loteId" = OLD.id)
       OR EXISTS (SELECT FROM "RetiroAsistencial" WHERE "loteId" = OLD.id)
     )
  THEN
    RAISE EXCEPTION 'El rótulo de un lote con historial no se puede modificar' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER proteger_rotulo_asistencial
  BEFORE UPDATE OF "numeroLote","fechaVencimiento","medicamentoId" ON "Lote"
  FOR EACH ROW EXECUTE FUNCTION proteger_rotulo_asistencial();

COMMIT;
