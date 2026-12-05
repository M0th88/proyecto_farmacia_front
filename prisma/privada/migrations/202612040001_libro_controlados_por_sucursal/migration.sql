CREATE TYPE "ControlLegal" AS ENUM ('PENDIENTE', 'NO_CONTROLADO', 'PSICOTROPICO', 'ESTUPEFACIENTE');
ALTER TYPE "TipoRegistroControlado" ADD VALUE 'DESTRUCCION';
ALTER TYPE "TipoRegistroControlado" ADD VALUE 'ROBO';
ALTER TYPE "TipoRegistroControlado" ADD VALUE 'PERDIDA';

ALTER TABLE "Medicamento"
  ADD COLUMN "controlLegal" "ControlLegal" NOT NULL DEFAULT 'PENDIENTE',
  ADD COLUMN "controlFuente" TEXT,
  ADD COLUMN "controlRevisadoPor" INTEGER,
  ADD COLUMN "controlRevisadoEn" TIMESTAMP(3);

ALTER TABLE "RegistroControlado"
  ADD COLUMN "sucursalId" INTEGER,
  ADD COLUMN "clase" "ControlLegal",
  ADD COLUMN "movimientoStockId" INTEGER,
  ADD COLUMN "referencia" TEXT,
  ADD COLUMN "claveOperacion" TEXT,
  ADD COLUMN "huellaOperacion" TEXT,
  ADD CONSTRAINT "RegistroControlado_sucursalId_fkey"
    FOREIGN KEY ("sucursalId") REFERENCES "Sucursal"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "RegistroControlado_movimientoStockId_fkey"
    FOREIGN KEY ("movimientoStockId") REFERENCES "MovimientoStock"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "RegistroControlado_saldo_local_check" CHECK ("sucursalId" IS NULL OR "saldo" >= 0);

CREATE UNIQUE INDEX "RegistroControlado_movimientoStockId_key" ON "RegistroControlado"("movimientoStockId");
CREATE UNIQUE INDEX "RegistroControlado_claveOperacion_key" ON "RegistroControlado"("claveOperacion");
CREATE UNIQUE INDEX "RegistroControlado_apertura_local_key" ON "RegistroControlado"("sucursalId", "medicamentoId")
  WHERE "sucursalId" IS NOT NULL AND "tipo" = 'APERTURA';
CREATE INDEX "RegistroControlado_sucursalId_medicamentoId_id_idx" ON "RegistroControlado"("sucursalId", "medicamentoId", "id");
CREATE INDEX "RegistroControlado_sucursalId_creadoEn_idx" ON "RegistroControlado"("sucursalId", "creadoEn");

ALTER TABLE "RevisionInventario" ADD COLUMN "referenciaRecepcion" TEXT;

CREATE TABLE "OperacionRecepcion" (
  "clave" TEXT PRIMARY KEY,
  "huella" TEXT NOT NULL,
  "resultado" JSONB NOT NULL,
  "creadaEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
