-- Cambio aditivo: conserva las ubicaciones de inventario y sus existencias.
CREATE TABLE "UbicacionGeografica" (
    "id" SERIAL NOT NULL,
    "nombre" TEXT NOT NULL,
    "activa" BOOLEAN NOT NULL DEFAULT true,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "UbicacionGeografica_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "UbicacionGeografica_nombre_key" ON "UbicacionGeografica"("nombre");

ALTER TABLE "Sucursal"
    ADD COLUMN "activa" BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN "ubicacionGeograficaId" INTEGER;

ALTER TABLE "UbicacionInventario"
    ADD COLUMN "activa" BOOLEAN NOT NULL DEFAULT true;

CREATE INDEX "Sucursal_ubicacionGeograficaId_idx" ON "Sucursal"("ubicacionGeograficaId");

ALTER TABLE "Sucursal" ADD CONSTRAINT "Sucursal_ubicacionGeograficaId_fkey"
    FOREIGN KEY ("ubicacionGeograficaId") REFERENCES "UbicacionGeografica"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;
