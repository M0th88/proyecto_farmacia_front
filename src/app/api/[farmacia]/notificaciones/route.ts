import { pharmacyRoute } from "@/lib/auth/pharmacy-route";
import { getPharmacyUser } from "@/lib/auth/session";
import { prismaPrivada } from "@/lib/db/prisma-privada";
import { branchScope } from "@/lib/private/branch-access";
import { dashboardSnapshot } from "@/lib/private/dashboard";
import { roleHasPermission } from "@/lib/private/permissions";
import { stockDate } from "@/lib/private/stock-dates";
import type { Notificacion } from "@/lib/types/notificaciones";

export const GET = pharmacyRoute(async (_request, pharmacy, db) => {
  const headers = { "Cache-Control": "private, no-store" };
  const user = await getPharmacyUser(pharmacy);
  if (!user)
    return Response.json(
      { error: "Debes iniciar sesión." },
      { status: 401, headers },
    );

  const isPrivate = pharmacy === "privada";
  const branchId = isPrivate ? branchScope(user) : undefined;
  const inventory = branchId !== 0 && roleHasPermission(user.rol, "inventario");
  const quarantineQuery = { by: ["tipo" as const], _count: true as const };
  const [snapshot, quarantines, recalls, orders] = await Promise.all([
    inventory
      ? (async () => {
          const branch = branchId
            ? await prismaPrivada.sucursal.findUnique({
                where: { id: branchId },
                select: { alertasDias: true },
              })
            : null;
          return dashboardSnapshot(
            isPrivate ? undefined : db,
            { sales: false, inventory: true },
            branchId
              ? {
                  sucursalId: branchId,
                  diasAlerta: Math.max(
                    ...(branch?.alertasDias.length ? branch.alertasDias : [30]),
                  ),
                }
              : undefined,
          );
        })()
      : null,
    inventory
      ? isPrivate
        ? prismaPrivada.casoCuarentena.groupBy({
            ...quarantineQuery,
            where: {
              resueltoEn: null,
              ...(branchId
                ? { stock: { ubicacion: { sucursalId: branchId } } }
                : {}),
            },
          })
        : db.casoCuarentena.groupBy({
            ...quarantineQuery,
            where: { resueltoEn: null },
          })
      : [],
    isPrivate && inventory
      ? prismaPrivada.alertaRetiro.count({ where: { estado: "ACTIVA" } })
      : inventory
        ? db.retiroAsistencial.count()
        : 0,
    isPrivate && roleHasPermission(user.rol, "compras")
      ? prismaPrivada.ordenCompra.count({
          where: {
            estado: { in: ["ENVIADA", "RECIBIDA_PARCIAL"] },
            fechaEsperada: {
              lt: new Date(`${stockDate(new Date())}T00:00:00Z`),
            },
          },
        })
      : 0,
  ]);
  const sanitary = quarantines.find(({ tipo }) => tipo === "SANITARIA");
  const temporary = quarantines.find(({ tipo }) => tipo === "TRANSITORIA");
  const expired =
    snapshot?.vencimientos.filter(({ dias }) => dias < 0).length ?? 0;
  const alerts: Notificacion[] = [
    {
      ruta: "/retiro-de-mercado",
      titulo: "Retiros de mercado activos",
      cantidad: recalls,
      prioridad: "alta",
    },
    {
      ruta: "/productos-vencidos",
      titulo: "Lotes vencidos",
      cantidad: expired,
      prioridad: "alta",
    },
    {
      ruta: "/cuarentena-sanitaria",
      titulo: "Casos en cuarentena sanitaria",
      cantidad: sanitary?._count ?? 0,
      prioridad: "alta",
    },
    {
      ruta: "/segregar-productos",
      titulo: "Lotes próximos a vencer",
      cantidad: (snapshot?.vencimientos.length ?? 0) - expired,
      prioridad: "normal",
    },
    {
      ruta: "/stocks-y-lotes",
      titulo: "Productos con stock bajo",
      cantidad: snapshot?.bajos.length ?? 0,
      prioridad: "normal",
    },
    {
      ruta: "/cuarentena-transitoria",
      titulo: "Casos en cuarentena transitoria",
      cantidad: temporary?._count ?? 0,
      prioridad: "normal",
    },
    {
      ruta: "/compras",
      titulo: "Órdenes de compra atrasadas",
      cantidad: orders,
      prioridad: "normal",
    },
  ];
  return Response.json(
    alerts.filter(({ cantidad }) => cantidad > 0),
    { headers },
  );
});
