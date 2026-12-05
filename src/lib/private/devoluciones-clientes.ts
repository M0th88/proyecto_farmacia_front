import "server-only";
import { createHash } from "node:crypto";
import { Prisma } from "@/generated/privada/client";
import { prismaPrivada as db } from "@/lib/db/prisma-privada";
import { canOperate } from "@/lib/fefo";
import { branchScope, requireBranch } from "@/lib/private/branch-access";
import { exigirUbicacionActiva } from "@/lib/private/configuracion-almacen";
import {
  type DevolucionClienteInput,
  importesNetos,
  reembolsoParcial,
} from "@/lib/types/devoluciones-clientes";

type User = {
  id: number;
  sucursalId: number | null;
  rol: { nombre: string; permisos: string[] };
};
export class DevolucionClienteError extends Error {}

export async function consultarDevolucion(ventaId: number, user: User) {
  const alcance = branchScope(user);
  requireBranch(alcance);
  const venta = await db.venta.findFirst({
    where: { id: ventaId, sucursalId: alcance },
    include: {
      detalles: {
        orderBy: { id: "asc" },
        include: { medicamento: { select: { nombre: true } }, lote: true },
      },
      devolucionesCliente: {
        orderBy: { id: "desc" },
        include: { detalles: true },
      },
    },
  });
  if (!venta)
    throw new DevolucionClienteError("La venta no existe en tu sucursal.");
  const [ubicaciones, revisiones] = await Promise.all([
    db.ubicacionInventario.findMany({
      where: {
        sucursalId: venta.sucursalId,
        activa: true,
        sucursal: { activa: true },
      },
      select: { id: true, nombre: true },
    }),
    db.revisionInventario.groupBy({
      by: ["detalleVentaId"],
      where: { detalleVentaId: { in: venta.detalles.map((d) => d.id) } },
      _sum: { cantidad: true },
    }),
  ]);
  const devueltas = new Map(
    revisiones.map((r) => [r.detalleVentaId, r._sum.cantidad ?? 0]),
  );
  const importes = importesNetos(
    Number(venta.total),
    venta.detalles.map((d) => ({
      id: d.id,
      subtotal: Number(d.subtotal) || Number(d.precioUnitario) * d.cantidad,
    })),
  );
  return {
    id: venta.id,
    estado: venta.estado,
    total: Number(venta.total),
    metodoPago: venta.metodoPago,
    ubicaciones,
    reembolsado: venta.devolucionesCliente.reduce(
      (n, d) => n + Number(d.monto),
      0,
    ),
    lineas: venta.detalles.map((d) => ({
      id: d.id,
      nombre: d.nombreProducto ?? d.medicamento.nombre,
      lote: d.lote.numeroLote,
      cantidad: d.cantidad,
      devueltas: devueltas.get(d.id) ?? 0,
      centavosNetos: importes.get(d.id) ?? 0,
    })),
    devoluciones: venta.devolucionesCliente.map((d) => ({
      id: d.id,
      fecha: d.creadoEn.toISOString(),
      monto: Number(d.monto),
      metodoPago: d.metodoPago,
      motivo: d.motivo,
      referencia: d.referencia,
      usuarioId: d.usuarioId,
      lineas: d.detalles.map((l) => ({
        detalleVentaId: l.detalleVentaId,
        cantidad: l.cantidad,
        revisionId: l.revisionId,
      })),
    })),
  };
}
export type DatosDevolucion = Awaited<ReturnType<typeof consultarDevolucion>>;

export async function devolverCliente(
  input: DevolucionClienteInput,
  user: User,
) {
  if (!canOperate(user, "devoluciones"))
    throw new DevolucionClienteError(
      "Sin permiso para registrar devoluciones.",
    );
  const alcance = branchScope(user);
  requireBranch(alcance);
  const datos = {
    ...input,
    lineas: [...input.lineas].sort(
      (a, b) => a.detalleVentaId - b.detalleVentaId,
    ),
  };
  const huella = createHash("sha256")
    .update(JSON.stringify(datos))
    .digest("hex");
  return db.$transaction(
    async (tx) => {
      const venta = await tx.venta.findFirst({
        where: { id: input.ventaId, sucursalId: alcance },
        include: { detalles: { include: { lote: true } } },
      });
      if (!venta || !venta.sucursalId)
        throw new DevolucionClienteError("La venta no existe en tu sucursal.");
      const anterior = await tx.devolucionCliente.findUnique({
        where: { claveOperacion: input.claveOperacion },
      });
      if (anterior) {
        if (
          anterior.usuarioId !== user.id ||
          anterior.huellaOperacion !== huella
        )
          throw new DevolucionClienteError(
            "La clave de devolución ya se usó con otros datos.",
          );
        return anterior;
      }
      if (venta.estado !== "CONFIRMADA")
        throw new DevolucionClienteError(
          "No se puede reembolsar una venta anulada.",
        );
      const ubicacion = await exigirUbicacionActiva(tx, input.ubicacionId);
      if (ubicacion.sucursalId !== venta.sucursalId)
        throw new DevolucionClienteError(
          "Selecciona una ubicación de la misma sucursal que la venta.",
        );
      const importes = importesNetos(
        Number(venta.total),
        venta.detalles.map((d) => ({
          id: d.id,
          subtotal: Number(d.subtotal) || Number(d.precioUnitario) * d.cantidad,
        })),
      );
      const lineas = [];
      for (const l of datos.lineas) {
        const detalle = venta.detalles.find((d) => d.id === l.detalleVentaId);
        if (!detalle)
          throw new DevolucionClienteError("Hay una línea ajena a la venta.");
        const previas = await tx.revisionInventario.aggregate({
          where: { detalleVentaId: detalle.id },
          _sum: { cantidad: true },
        });
        const cantidadPrevia = previas._sum.cantidad ?? 0;
        const monto = reembolsoParcial(
          importes.get(detalle.id) ?? 0,
          detalle.cantidad,
          cantidadPrevia,
          l.cantidad,
        );
        lineas.push({ detalle, cantidad: l.cantidad, monto });
      }
      const monto = lineas.reduce(
        (n, l) => n.add(l.monto),
        new Prisma.Decimal(0),
      );
      let movimientoCajaId: number | undefined;
      if (input.metodoPago === "EFECTIVO" && monto.gt(0)) {
        if (!canOperate(user, "caja"))
          throw new DevolucionClienteError(
            "Necesitas permiso de caja para reembolsar efectivo.",
          );
        const turno = await tx.turnoCaja.findFirst({
          where: { usuarioId: user.id, cerradoEn: null },
          include: { movimientos: true },
        });
        if (!turno)
          throw new DevolucionClienteError(
            "Abre un turno de caja antes de reembolsar efectivo.",
          );
        const ventas = await tx.venta.aggregate({
          where: {
            usuarioId: user.id,
            metodoPago: "EFECTIVO",
            estado: "CONFIRMADA",
            creadaEn: { gte: turno.abiertoEn },
          },
          _sum: { total: true },
        });
        const disponible = turno.movimientos.reduce(
          (n, m) => (m.tipo === "INGRESO" ? n.add(m.monto) : n.sub(m.monto)),
          turno.montoInicial.add(ventas._sum.total ?? 0),
        );
        if (disponible.lt(monto))
          throw new DevolucionClienteError(
            "No hay efectivo suficiente en el turno para este reembolso.",
          );
        const movimiento = await tx.movimientoCaja.create({
          data: {
            turnoId: turno.id,
            usuarioId: user.id,
            tipo: "EGRESO",
            monto,
            motivo: `Devolución cliente · Venta #${venta.id} · ${input.referencia}`,
          },
        });
        movimientoCajaId = movimiento.id;
      }
      const devolucion = await tx.devolucionCliente.create({
        data: {
          claveOperacion: input.claveOperacion,
          huellaOperacion: huella,
          ventaId: venta.id,
          usuarioId: user.id,
          motivo: input.motivo,
          metodoPago: input.metodoPago,
          referencia: input.referencia,
          monto,
          movimientoCajaId,
        },
      });
      for (const { detalle, cantidad, monto: importe } of lineas) {
        const revision = await tx.revisionInventario.create({
          data: {
            medicamentoId: detalle.medicamentoId,
            ubicacionId: ubicacion.id,
            cantidad,
            numeroLote: detalle.lote.numeroLote,
            rotuloVencimiento: detalle.lote.rotuloVencimiento,
            precisionVencimiento: detalle.lote.precisionVencimiento,
            fechaFabricacion: detalle.lote.fechaFabricacion,
            fechaRecepcion: new Date(),
            detalleVentaId: detalle.id,
            origen: "DEVOLUCION",
            motivo: `Devolución #${devolucion.id}: ${input.motivo}`,
            registradoPor: user.id,
          },
        });
        await tx.devolucionClienteDetalle.create({
          data: {
            devolucionId: devolucion.id,
            detalleVentaId: detalle.id,
            cantidad,
            monto: importe,
            revisionId: revision.id,
          },
        });
      }
      return devolucion;
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
  );
}
