import "server-only";
import { panelDay } from "@/lib/dashboard-summary";
import type { PharmacyDb } from "@/lib/db/pharmacy-db";
import { prismaPrivada } from "@/lib/db/prisma-privada";
import { stockDisponibleFefo } from "@/lib/fefo";
import {
  diasParaVencerEnAsistencial,
  fechaVencimientoAsistencial,
  stockDate,
  stockDaysRemaining,
  stockExpiry,
  vencioEnAsistencial,
} from "@/lib/private/stock-dates";
import type { DashboardData } from "@/lib/types/panel";

export async function dashboardSnapshot(
  db?: PharmacyDb,
  access = { sales: true, inventory: true },
  scope?: { sucursalId: number; diasAlerta?: number },
): Promise<DashboardData> {
  const now = new Date();
  const today = stockDate(now);
  const start = new Date(stockExpiry(panelDay(today, -60)).getTime() + 1);
  const salesQuery = {
    where: { creadaEn: { gte: start, lte: now } },
    orderBy: { creadaEn: "desc" },
    select: {
      id: true,
      creadaEn: true,
      total: true,
      metodoPago: true,
      detalles: {
        select: {
          medicamentoId: true,
          cantidad: true,
          subtotal: true,
          medicamento: { select: { nombre: true } },
        },
      },
    },
  } as const;
  const productsQuery = {
    select: {
      id: true,
      nombre: true,
      activo: true,
      stockMinimo: true,
      lotes: {
        include: {
          stocks: {
            include: { ubicacion: true },
          },
        },
      },
    },
  } as const;
  const [sales, products] = await Promise.all([
    !access.sales
      ? []
      : db
        ? db.venta.findMany(salesQuery)
        : prismaPrivada.venta.findMany({
            ...salesQuery,
            where: {
              ...salesQuery.where,
              estado: "CONFIRMADA",
              sucursalId: scope?.sucursalId,
            },
          }),
    !access.inventory
      ? []
      : db
        ? db.medicamento.findMany({
            select: {
              ...productsQuery.select,
              lotes: {
                include: {
                  ...productsQuery.select.lotes.include,
                  retiro: { select: { id: true } },
                },
              },
            },
          })
        : prismaPrivada.medicamento.findMany({
            select: {
              ...productsQuery.select,
              lotes: {
                include: {
                  stocks: {
                    ...productsQuery.select.lotes.include.stocks,
                    where: scope
                      ? { ubicacion: { sucursalId: scope.sucursalId } }
                      : undefined,
                  },
                },
              },
            },
          }),
  ]);
  const inventory = { vigente: 0, proximo: 0, vencido: 0 };
  const lows: DashboardData["bajos"] = [];
  const expiries: DashboardData["vencimientos"] = [];
  let availableUnits = 0;
  for (const product of products) {
    let available = 0;
    for (const lot of product.lotes) {
      const quantity = lot.stocks.reduce(
        (sum, stock) => sum + stock.cantidad,
        0,
      );
      const days = db
        ? diasParaVencerEnAsistencial(lot.fechaVencimiento, today)
        : stockDaysRemaining(lot.fechaVencimiento, now);
      const vencido = db
        ? vencioEnAsistencial(lot.fechaVencimiento, today)
        : lot.fechaVencimiento <= now;
      if (vencido) inventory.vencido += quantity;
      else {
        if (!("retiro" in lot && lot.retiro))
          available += lot.stocks
            .filter((stock) => db || stockDisponibleFefo(stock, lot, now))
            .reduce(
              (sum, stock) =>
                sum + stock.cantidad - (stock.cantidadBloqueada ?? 0),
              0,
            );
        if (days <= 30) inventory.proximo += quantity;
        else inventory.vigente += quantity;
      }
      if (quantity > 0 && days <= (scope?.diasAlerta ?? 30))
        expiries.push({
          id: lot.id,
          nombre: product.nombre,
          lote: lot.numeroLote,
          dias: vencido ? Math.min(-1, days) : days,
          ...(db && {
            fechaRotulo: fechaVencimientoAsistencial(lot.fechaVencimiento),
          }),
          cantidad: quantity,
        });
    }
    if (product.activo) availableUnits += available;
    if (
      product.activo &&
      product.stockMinimo > 0 &&
      available <= product.stockMinimo
    )
      lows.push({
        id: product.id,
        nombre: product.nombre,
        cantidad: available,
        minimo: product.stockMinimo,
      });
  }
  lows.sort(
    (a, b) =>
      a.cantidad / a.minimo - b.cantidad / b.minimo ||
      a.nombre.localeCompare(b.nombre, "es"),
  );
  expiries.sort(
    (a, b) => a.dias - b.dias || a.nombre.localeCompare(b.nombre, "es"),
  );
  return {
    hoy: today,
    actualizado: now.toISOString(),
    productos: products.length,
    activos: products.filter((product) => product.activo).length,
    disponibles: availableUnits,
    inventario: inventory,
    bajos: lows,
    vencimientos: expiries,
    ventas: sales.map((sale) => ({
      id: sale.id,
      fecha: sale.creadaEn.toISOString(),
      dia: stockDate(sale.creadaEn),
      total: Number(sale.total),
      metodo: sale.metodoPago,
      items: sale.detalles.map((item) => ({
        medicamentoId: item.medicamentoId,
        nombre: item.medicamento.nombre,
        cantidad: item.cantidad,
        subtotal: Number(item.subtotal),
      })),
    })),
  };
}
