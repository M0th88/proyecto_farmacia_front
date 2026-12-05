-- Solo agrega el registro comercial de devoluciones; no modifica datos previos.
CREATE TABLE "DevolucionCliente" (
  "id" SERIAL PRIMARY KEY,
  "claveOperacion" TEXT NOT NULL,
  "huellaOperacion" TEXT NOT NULL,
  "ventaId" INTEGER NOT NULL,
  "usuarioId" INTEGER NOT NULL,
  "motivo" TEXT NOT NULL,
  "metodoPago" "MetodoPago" NOT NULL,
  "referencia" TEXT NOT NULL,
  "monto" DECIMAL(12,2) NOT NULL CHECK ("monto" >= 0),
  "movimientoCajaId" INTEGER,
  "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "DevolucionCliente_ventaId_fkey" FOREIGN KEY ("ventaId") REFERENCES "Venta"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE TABLE "DevolucionClienteDetalle" (
  "id" SERIAL PRIMARY KEY,
  "devolucionId" INTEGER NOT NULL,
  "detalleVentaId" INTEGER NOT NULL,
  "cantidad" INTEGER NOT NULL CHECK ("cantidad" > 0),
  "monto" DECIMAL(12,2) NOT NULL CHECK ("monto" >= 0),
  "revisionId" INTEGER NOT NULL,
  CONSTRAINT "DevolucionClienteDetalle_devolucionId_fkey" FOREIGN KEY ("devolucionId") REFERENCES "DevolucionCliente"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "DevolucionClienteDetalle_detalleVentaId_fkey" FOREIGN KEY ("detalleVentaId") REFERENCES "DetalleVenta"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "DevolucionClienteDetalle_revisionId_fkey" FOREIGN KEY ("revisionId") REFERENCES "RevisionInventario"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "DevolucionCliente_claveOperacion_key" ON "DevolucionCliente"("claveOperacion");
CREATE UNIQUE INDEX "DevolucionCliente_movimientoCajaId_key" ON "DevolucionCliente"("movimientoCajaId");
CREATE INDEX "DevolucionCliente_ventaId_creadoEn_idx" ON "DevolucionCliente"("ventaId", "creadoEn");
CREATE INDEX "DevolucionCliente_creadoEn_idx" ON "DevolucionCliente"("creadoEn");
CREATE UNIQUE INDEX "DevolucionClienteDetalle_revisionId_key" ON "DevolucionClienteDetalle"("revisionId");
CREATE INDEX "DevolucionClienteDetalle_detalleVentaId_idx" ON "DevolucionClienteDetalle"("detalleVentaId");
CREATE UNIQUE INDEX "DevolucionClienteDetalle_devolucionId_detalleVentaId_key" ON "DevolucionClienteDetalle"("devolucionId", "detalleVentaId");
