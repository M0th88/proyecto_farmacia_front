ALTER TABLE "Usuario" ADD COLUMN "sucursalId" INTEGER;
CREATE INDEX "Usuario_sucursalId_idx" ON "Usuario"("sucursalId");
ALTER TABLE "Usuario" ADD CONSTRAINT "Usuario_sucursalId_fkey" FOREIGN KEY ("sucursalId") REFERENCES "Sucursal"("id") ON DELETE SET NULL ON UPDATE CASCADE;
