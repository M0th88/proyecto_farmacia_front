BEGIN;

ALTER TABLE "Medicamento"
  ADD COLUMN "frioMinimo" DOUBLE PRECISION,
  ADD COLUMN "frioMaximo" DOUBLE PRECISION,
  ADD COLUMN "frioReferencia" TEXT,
  ADD COLUMN "frioConfiguradoPor" INTEGER,
  ADD COLUMN "frioConfiguradoEn" TIMESTAMP(3),
  ADD CONSTRAINT "Medicamento_rango_frio_check" CHECK (
    ("frioMinimo" IS NULL AND "frioMaximo" IS NULL) OR
    ("frioMinimo" IS NOT NULL AND "frioMaximo" IS NOT NULL AND "frioMinimo" < "frioMaximo")
  );

CREATE TABLE "EquipoFrio" (
  "id" SERIAL PRIMARY KEY,
  "ubicacionId" INTEGER NOT NULL UNIQUE REFERENCES "UbicacionInventario"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "nombre" TEXT NOT NULL,
  "minima" DOUBLE PRECISION NOT NULL,
  "maxima" DOUBLE PRECISION NOT NULL,
  "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "creadoPor" INTEGER NOT NULL,
  CONSTRAINT "EquipoFrio_rango_check" CHECK ("minima" < "maxima")
);

CREATE TABLE "IncidenteFrio" (
  "id" SERIAL PRIMARY KEY,
  "equipoId" INTEGER NOT NULL REFERENCES "EquipoFrio"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "origen" TEXT NOT NULL,
  "motivo" TEXT NOT NULL,
  "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "creadoPor" INTEGER NOT NULL,
  "resueltoEn" TIMESTAMP(3)
);
CREATE INDEX "IncidenteFrio_equipoId_resueltoEn_idx" ON "IncidenteFrio"("equipoId", "resueltoEn");
CREATE UNIQUE INDEX "IncidenteFrio_equipo_abierto_key" ON "IncidenteFrio"("equipoId")
  WHERE "origen" = 'EQUIPO' AND "resueltoEn" IS NULL;

CREATE TABLE "LecturaFrio" (
  "id" SERIAL PRIMARY KEY,
  "equipoId" INTEGER NOT NULL REFERENCES "EquipoFrio"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "incidenteId" INTEGER REFERENCES "IncidenteFrio"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "stockId" INTEGER REFERENCES "Stock"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "origen" TEXT NOT NULL,
  "minima" DOUBLE PRECISION NOT NULL,
  "maxima" DOUBLE PRECISION NOT NULL,
  "limiteMinimo" DOUBLE PRECISION NOT NULL,
  "limiteMaximo" DOUBLE PRECISION NOT NULL,
  "fueraDeRango" BOOLEAN NOT NULL,
  "referencia" TEXT NOT NULL,
  "observadaEn" TIMESTAMP(3) NOT NULL,
  "registradaEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "registradaPor" INTEGER NOT NULL,
  "clave" TEXT UNIQUE,
  CONSTRAINT "LecturaFrio_rangos_check" CHECK ("minima" <= "maxima" AND "limiteMinimo" < "limiteMaximo")
);
CREATE INDEX "LecturaFrio_equipoId_origen_observadaEn_idx" ON "LecturaFrio"("equipoId", "origen", "observadaEn");
CREATE INDEX "LecturaFrio_incidenteId_idx" ON "LecturaFrio"("incidenteId");

CREATE TABLE "DecisionFrio" (
  "id" SERIAL PRIMARY KEY,
  "incidenteId" INTEGER NOT NULL REFERENCES "IncidenteFrio"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "decision" TEXT NOT NULL,
  "motivo" TEXT NOT NULL,
  "respaldo" TEXT NOT NULL,
  "usuarioId" INTEGER NOT NULL,
  "creadaEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "clave" TEXT NOT NULL UNIQUE
);
CREATE INDEX "DecisionFrio_incidenteId_idx" ON "DecisionFrio"("incidenteId");

ALTER TABLE "CasoCuarentena" ADD COLUMN "incidenteFrioId" INTEGER
  REFERENCES "IncidenteFrio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "CasoCuarentena_incidenteFrioId_idx" ON "CasoCuarentena"("incidenteFrioId");

ALTER TABLE "RevisionInventario" ADD COLUMN "evidenciaFrio" JSONB;

COMMIT;
