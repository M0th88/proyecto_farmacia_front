import { z } from "zod";

const id = z.number().int().positive().max(2_147_483_647);
export const devolucionClienteSchema = z
  .object({
    claveOperacion: z.uuid(),
    ventaId: id,
    ubicacionId: id,
    motivo: z.string().trim().min(5).max(500),
    metodoPago: z.enum(["EFECTIVO", "DEBITO", "CREDITO", "TRANSFERENCIA"]),
    referencia: z.string().trim().min(3).max(180),
    confirmado: z.literal(true),
    lineas: z
      .array(z.object({ detalleVentaId: id, cantidad: id }))
      .min(1)
      .max(200),
  })
  .refine(
    ({ lineas }) =>
      new Set(lineas.map((l) => l.detalleVentaId)).size === lineas.length,
    "No repitas una línea de venta.",
  );
export type DevolucionClienteInput = z.infer<typeof devolucionClienteSchema>;

/** Distribuye el importe pagado, incluido el descuento, sin perder centavos. */
export function importesNetos(
  total: number,
  lineas: { id: number; subtotal: number }[],
) {
  const ordenadas = [...lineas].sort((a, b) => a.id - b.id);
  const bruto = ordenadas.reduce((n, l) => n + Math.round(l.subtotal * 100), 0);
  const pagado = Math.round(total * 100);
  if (
    !Number.isSafeInteger(pagado) ||
    pagado < 0 ||
    bruto <= 0 ||
    pagado > bruto
  )
    throw new Error("El importe de la venta no permite calcular el reembolso.");
  let acumulado = 0;
  let asignado = 0;
  return new Map(
    ordenadas.map((l) => {
      acumulado += Math.round(l.subtotal * 100);
      const siguiente = proporcionRedondeada(pagado, acumulado, bruto);
      const monto = siguiente - asignado;
      asignado = siguiente;
      return [l.id, monto];
    }),
  );
}

export function reembolsoParcial(
  centavos: number,
  vendidas: number,
  devueltas: number,
  cantidad: number,
) {
  if (
    vendidas <= 0 ||
    devueltas < 0 ||
    cantidad <= 0 ||
    devueltas + cantidad > vendidas
  )
    throw new Error("La cantidad supera lo vendido pendiente de devolución.");
  return (
    (proporcionRedondeada(centavos, devueltas + cantidad, vendidas) -
      proporcionRedondeada(centavos, devueltas, vendidas)) /
    100
  );
}

function proporcionRedondeada(
  importe: number,
  cantidad: number,
  total: number,
) {
  return Number(
    (BigInt(importe) * BigInt(cantidad) * BigInt(2) + BigInt(total)) /
      (BigInt(total) * BigInt(2)),
  );
}
