import "server-only";
import { registrarEvento } from "@/lib/auditoria/eventos";
import { prismaAsistencial as db } from "@/lib/db/prisma-asistencial";
import { vencioEnAsistencial } from "@/lib/private/stock-dates";
import { esFiscalizado } from "@/lib/types/controlados";
import type { OperacionAsistencial } from "@/lib/types/trazabilidad-asistencial";
import { registrarMovimientoAsistencial } from "./movimientos";

export class ErrorTrazabilidad extends Error {}

type Operacion<T> = Extract<OperacionAsistencial, { accion: T }>;

export function retirarLote(input: Operacion<"RETIRAR">, usuarioId: number) {
  return db.$transaction(
    async (tx) => {
      const lote = await tx.lote.findUnique({
        where: { id: input.loteId },
        include: { retiro: true },
      });
      if (!lote) throw new ErrorTrazabilidad("El lote no existe.");
      if (lote.retiro) {
        if (
          lote.retiro.referencia === input.referencia &&
          lote.retiro.motivo === input.motivo
        )
          return { id: lote.retiro.id };
        throw new ErrorTrazabilidad(
          "El lote ya está retirado. Consulta la alerta registrada.",
        );
      }
      const alerta = await tx.retiroAsistencial.create({
        data: {
          loteId: lote.id,
          referencia: input.referencia,
          motivo: input.motivo,
          usuarioId,
        },
        select: { id: true },
      });
      // Serializa el retiro contra entregas y ajustes que ya leyeron el lote.
      await tx.stock.updateMany({
        where: { loteId: lote.id },
        data: { cantidad: { increment: 0 } },
      });
      await registrarEvento(tx, "asistencial", usuarioId, {
        accion: "DECIDIR",
        entidad: "REVISION_INVENTARIO",
        entidadId: lote.id,
        motivo: "MANTENER",
        datos: { registroId: alerta.id },
      });
      return alerta;
    },
    { isolationLevel: "Serializable" },
  );
}

export function trasladarStock(
  input: Operacion<"TRASLADAR">,
  usuarioId: number,
  puedeControlar: boolean,
) {
  return db.$transaction(
    async (tx) => {
      const stock = await tx.stock.findUnique({
        where: { id: input.stockId },
        include: { lote: { include: { medicamento: true, retiro: true } } },
      });
      if (!stock)
        throw new ErrorTrazabilidad(
          "La existencia de origen ya no está disponible.",
        );
      const anterior = await tx.movimientoStock.findUnique({
        where: { claveOperacion: input.claveOperacion },
      });
      if (anterior) {
        if (
          anterior.usuarioId !== usuarioId ||
          anterior.loteId !== stock.loteId ||
          anterior.ubicacionId !== stock.ubicacionId ||
          anterior.destinoId !== input.destinoId ||
          anterior.cantidad !== input.cantidad ||
          anterior.motivo !== input.motivo
        )
          throw new ErrorTrazabilidad("La clave corresponde a otro traslado.");
        return { id: anterior.id };
      }
      if (stock.ubicacionId === input.destinoId)
        throw new ErrorTrazabilidad("Elige una ubicación distinta del origen.");
      if (stock.lote.retiro || vencioEnAsistencial(stock.lote.fechaVencimiento))
        throw new ErrorTrazabilidad("El lote está retirado o vencido.");
      if (typeof stock.lote.medicamento.frioMinimo === "number")
        throw new ErrorTrazabilidad(
          "El traslado refrigerado requiere un registro de temperatura en el destino.",
        );
      if (esFiscalizado(stock.lote.medicamento.controlLegal) && !puedeControlar)
        throw new ErrorTrazabilidad(
          "El traslado requiere autorización de controlados.",
        );
      const destino = await tx.ubicacionInventario.findUnique({
        where: { id: input.destinoId },
        select: { id: true },
      });
      if (!destino)
        throw new ErrorTrazabilidad("La ubicación de destino no existe.");
      const descuento = await tx.stock.updateMany({
        where: {
          id: stock.id,
          cantidadBloqueada: stock.cantidadBloqueada,
          cantidad: { gte: stock.cantidadBloqueada + input.cantidad },
          lote: { retiro: null },
        },
        data: { cantidad: { decrement: input.cantidad } },
      });
      if (!descuento.count)
        throw new ErrorTrazabilidad(
          "Las unidades disponibles cambiaron. Actualiza la ficha.",
        );
      await tx.stock.upsert({
        where: {
          loteId_ubicacionId: { loteId: stock.loteId, ubicacionId: destino.id },
        },
        create: {
          loteId: stock.loteId,
          ubicacionId: destino.id,
          cantidad: input.cantidad,
        },
        update: { cantidad: { increment: input.cantidad } },
      });
      const movimiento = await registrarMovimientoAsistencial(tx, {
        loteId: stock.loteId,
        ubicacionId: stock.ubicacionId,
        destinoId: destino.id,
        usuarioId,
        origen: "TRASLADO",
        tipo: "TRASPASO",
        cantidad: input.cantidad,
        motivo: input.motivo,
        claveOperacion: input.claveOperacion,
      });
      return { id: movimiento.id };
    },
    { isolationLevel: "Serializable" },
  );
}

export function corregirEntrega(
  input: Operacion<"CORREGIR">,
  usuarioId: number,
  puedeControlar: boolean,
) {
  return db.$transaction(
    async (tx) => {
      const previa = await tx.correccionDispensacion.findUnique({
        where: { claveOperacion: input.claveOperacion },
      });
      if (previa) {
        if (
          previa.detalleId !== input.detalleId ||
          previa.cantidad !== input.cantidad ||
          previa.destino !== input.destino ||
          previa.motivo !== input.motivo ||
          previa.usuarioId !== usuarioId
        )
          throw new ErrorTrazabilidad(
            "La clave corresponde a otra corrección.",
          );
        return { id: previa.id };
      }
      const detalle = await tx.dispensacionDetalle.findUnique({
        where: { id: input.detalleId },
        include: {
          dispensacion: true,
          lote: { include: { medicamento: true, retiro: true } },
        },
      });
      if (
        !detalle ||
        detalle.cantidad - detalle.cantidadCorregida < input.cantidad
      )
        throw new ErrorTrazabilidad(
          "La cantidad supera las unidades entregadas que aún se pueden corregir.",
        );
      if (
        (detalle.revisionControlId ||
          esFiscalizado(detalle.lote.medicamento.controlLegal)) &&
        !puedeControlar
      )
        throw new ErrorTrazabilidad(
          "La corrección requiere autorización de controlados.",
        );
      const cuarentena = input.destino === "CUARENTENA";
      if (
        !cuarentena &&
        (detalle.lote.retiro ||
          vencioEnAsistencial(detalle.lote.fechaVencimiento) ||
          !detalle.lote.medicamento.activo ||
          typeof detalle.lote.medicamento.frioMinimo === "number")
      )
        throw new ErrorTrazabilidad(
          "Estas unidades requieren cuarentena por su estado o conservación.",
        );
      const ubicacion = await tx.ubicacionInventario.findUnique({
        where: { id: detalle.ubicacionId },
        select: { id: true },
      });
      if (!ubicacion)
        throw new ErrorTrazabilidad("La ubicación original ya no existe.");
      const cambio = await tx.dispensacionDetalle.updateMany({
        where: { id: detalle.id, cantidadCorregida: detalle.cantidadCorregida },
        data: { cantidadCorregida: { increment: input.cantidad } },
      });
      if (!cambio.count)
        throw new ErrorTrazabilidad(
          "La entrega ya fue corregida. Actualiza la ficha.",
        );
      if (detalle.dispensacion.recetaId) {
        const saldo = await tx.recetaAsistencialLinea.updateMany({
          where: {
            recetaId: detalle.dispensacion.recetaId,
            medicamentoId: detalle.medicamentoId,
            entregada: { gte: input.cantidad },
          },
          data: { entregada: { decrement: input.cantidad } },
        });
        if (!saldo.count)
          throw new ErrorTrazabilidad(
            "El saldo de la receta requiere conciliación.",
          );
      }
      const bloqueada = cuarentena ? input.cantidad : 0;
      const stock = await tx.stock.upsert({
        where: {
          loteId_ubicacionId: {
            loteId: detalle.loteId,
            ubicacionId: ubicacion.id,
          },
        },
        create: {
          loteId: detalle.loteId,
          ubicacionId: ubicacion.id,
          cantidad: input.cantidad,
          cantidadBloqueada: bloqueada,
        },
        update: {
          cantidad: { increment: input.cantidad },
          cantidadBloqueada: { increment: bloqueada },
        },
      });
      const caso = cuarentena
        ? await tx.casoCuarentena.create({
            data: {
              stockId: stock.id,
              tipo: "SANITARIA",
              cantidad: input.cantidad,
              motivo: input.motivo,
              registradoPor: usuarioId,
            },
            select: { id: true },
          })
        : null;
      const correccion = await tx.correccionDispensacion.create({
        data: {
          detalleId: detalle.id,
          cantidad: input.cantidad,
          motivo: input.motivo,
          destino: input.destino,
          usuarioId,
          claveOperacion: input.claveOperacion,
          casoId: caso?.id,
        },
        select: { id: true },
      });
      await registrarMovimientoAsistencial(tx, {
        loteId: detalle.loteId,
        ubicacionId: ubicacion.id,
        usuarioId,
        origen: "CORRECCION_ENTREGA",
        tipo: "ENTRADA",
        cantidad: input.cantidad,
        motivo: input.motivo,
        correccionId: correccion.id,
        dispensacionDetalleId: detalle.id,
      });
      await registrarEvento(tx, "asistencial", usuarioId, {
        accion: "DECIDIR",
        entidad: "DISPENSACION",
        entidadId: detalle.dispensacionId,
        motivo: "CONCILIACION",
        datos: { registroId: correccion.id, cantidad: input.cantidad },
      });
      return correccion;
    },
    { isolationLevel: "Serializable" },
  );
}
