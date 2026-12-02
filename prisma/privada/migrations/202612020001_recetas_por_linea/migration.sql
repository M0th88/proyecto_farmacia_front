ALTER TABLE "Receta"
  ADD COLUMN "sucursalId" INTEGER,
  ADD COLUMN "claveDocumento" TEXT,
  ADD COLUMN "referenciaDocumento" TEXT,
  ADD COLUMN "permiteParcial" BOOLEAN NOT NULL DEFAULT false,
  ADD CONSTRAINT "Receta_sucursalId_fkey"
    FOREIGN KEY ("sucursalId") REFERENCES "Sucursal"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "Receta_parcial_simple_check" CHECK (NOT "permiteParcial" OR "tipo" = 'SIMPLE');

CREATE UNIQUE INDEX "Receta_claveDocumento_key" ON "Receta"("claveDocumento");
CREATE UNIQUE INDEX "Receta_referenciaDocumento_key" ON "Receta"("referenciaDocumento");
CREATE INDEX "Receta_sucursalId_idx" ON "Receta"("sucursalId");

CREATE TABLE "RecetaLinea" (
  "id" SERIAL PRIMARY KEY,
  "recetaId" INTEGER NOT NULL,
  "medicamentoId" INTEGER NOT NULL,
  "presentacion" TEXT NOT NULL,
  "unidad" TEXT NOT NULL DEFAULT 'PRESENTACION',
  "cantidadPrescrita" INTEGER NOT NULL,
  "cantidadDispensada" INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "RecetaLinea_cantidades_check"
    CHECK ("cantidadPrescrita" > 0 AND "cantidadDispensada" BETWEEN 0 AND "cantidadPrescrita"),
  CONSTRAINT "RecetaLinea_recetaId_fkey"
    FOREIGN KEY ("recetaId") REFERENCES "Receta"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "RecetaLinea_medicamentoId_fkey"
    FOREIGN KEY ("medicamentoId") REFERENCES "Medicamento"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "RecetaLinea_recetaId_medicamentoId_key" ON "RecetaLinea"("recetaId", "medicamentoId");
CREATE INDEX "RecetaLinea_medicamentoId_idx" ON "RecetaLinea"("medicamentoId");

ALTER TABLE "DetalleVenta"
  ADD COLUMN "recetaLineaId" INTEGER,
  ADD CONSTRAINT "DetalleVenta_recetaLineaId_fkey"
    FOREIGN KEY ("recetaLineaId") REFERENCES "RecetaLinea"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "DetalleVenta_recetaLineaId_idx" ON "DetalleVenta"("recetaLineaId");

CREATE TABLE "RechazoReceta" (
  "id" SERIAL PRIMARY KEY,
  "sucursalId" INTEGER NOT NULL,
  "referenciaDocumento" TEXT NOT NULL,
  "motivo" TEXT NOT NULL,
  "revisadaPor" INTEGER NOT NULL,
  "creadaEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "RechazoReceta_sucursalId_fkey"
    FOREIGN KEY ("sucursalId") REFERENCES "Sucursal"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "RechazoReceta_sucursalId_creadaEn_idx" ON "RechazoReceta"("sucursalId", "creadaEn");
