BEGIN;

CREATE TABLE "RegistroContingencia" (
  "id" SERIAL PRIMARY KEY,
  "clave" TEXT NOT NULL UNIQUE,
  "folio" TEXT NOT NULL,
  "sucursalId" INTEGER,
  "ocurridaEn" TIMESTAMP(3) NOT NULL,
  "huella" TEXT NOT NULL,
  "operacionId" INTEGER NOT NULL UNIQUE,
  "conciliadaPor" INTEGER NOT NULL,
  "conciliadaEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "RegistroContingencia_sucursalId_id_idx" ON "RegistroContingencia"("sucursalId", "id");

CREATE TABLE "CasoRam" (
  "id" SERIAL PRIMARY KEY,
  "sucursalId" INTEGER,
  "estado" TEXT NOT NULL DEFAULT 'REGISTRADA' CHECK ("estado" IN ('REGISTRADA','EN_REVISION','LISTA','NOTIFICADA','CERRADA')),
  "version" INTEGER NOT NULL DEFAULT 1,
  "medicamentoId" INTEGER NOT NULL,
  "medicamentoNombre" TEXT NOT NULL,
  "loteId" INTEGER,
  "numeroLote" TEXT,
  "operacionId" INTEGER,
  "detalleId" INTEGER,
  "pacienteRef" TEXT NOT NULL,
  "observadaEn" TIMESTAMP(3) NOT NULL,
  "conocidaEn" TIMESTAMP(3) NOT NULL,
  "administradaEn" TIMESTAMP(3),
  "reaccion" TEXT NOT NULL,
  "seriedad" TEXT NOT NULL CHECK ("seriedad" IN ('POR_EVALUAR','NO_SERIA','SERIA')),
  "evolucion" TEXT NOT NULL,
  "creadoPor" INTEGER NOT NULL,
  "referenteId" INTEGER,
  "evidenciaFolio" TEXT UNIQUE,
  "evidenciaAdjuntoId" UUID,
  "notificadaEn" TIMESTAMP(3),
  "notificadaPor" INTEGER,
  "cerradaEn" TIMESTAMP(3),
  "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "actualizadoEn" TIMESTAMP(3) NOT NULL,
  CHECK ("estado" NOT IN ('NOTIFICADA','CERRADA') OR (
    "notificadaEn" IS NOT NULL AND "notificadaPor" IS NOT NULL AND
    ("evidenciaFolio" IS NOT NULL OR "evidenciaAdjuntoId" IS NOT NULL)
  ))
);
CREATE INDEX "CasoRam_sucursalId_estado_id_idx" ON "CasoRam"("sucursalId","estado","id");
CREATE INDEX "CasoRam_creadoPor_id_idx" ON "CasoRam"("creadoPor","id");

CREATE TABLE "SeguimientoRam" (
  "id" SERIAL PRIMARY KEY,
  "casoId" INTEGER NOT NULL REFERENCES "CasoRam"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "actorId" INTEGER NOT NULL,
  "accion" TEXT NOT NULL,
  "detalle" TEXT,
  "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "SeguimientoRam_casoId_id_idx" ON "SeguimientoRam"("casoId","id");

ALTER TABLE "AdjuntoPrivado" DROP CONSTRAINT "AdjuntoPrivado_tipo_check";
ALTER TABLE "AdjuntoPrivado" ADD CONSTRAINT "AdjuntoPrivado_tipo_check"
  CHECK ("tipo" IN ('FICHA_CLINICA','RECETA','INCIDENTE_FRIO','LIBRO_CONTROLADOS','CASO_RAM'));

COMMIT;
