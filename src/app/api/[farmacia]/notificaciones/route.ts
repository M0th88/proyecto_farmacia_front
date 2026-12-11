import { pharmacyRoute } from "@/lib/auth/pharmacy-route";
import { getPharmacyUser } from "@/lib/auth/session";
import { prismaPrivada } from "@/lib/db/prisma-privada";
import { accesoRam } from "@/lib/farmacovigilancia/casos";
import { branchScope } from "@/lib/private/branch-access";
import { dashboardSnapshot } from "@/lib/private/dashboard";
import {
  canAccessSection,
  roleHasPermission,
  rolePermissions,
} from "@/lib/private/permissions";
import { rangoReporte } from "@/lib/private/reportes";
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
  const permissions = rolePermissions(user.rol);
  const inventory =
    branchId !== 0 && canAccessSection(permissions, "/stocks-y-lotes");
  const canSeeRam =
    branchId !== 0 && canAccessSection(permissions, "/farmacovigilancia");
  const canSign =
    isPrivate &&
    branchId !== 0 &&
    roleHasPermission(user.rol, "controlados_firmar");
  const reportRange = rangoReporte();
  const quarantineQuery = { by: ["tipo" as const], _count: true as const };
  const [
    snapshot,
    quarantines,
    recalls,
    orders,
    cold,
    ram,
    signatures,
    pendingDispensations,
  ] = await Promise.all([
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
    inventory
      ? isPrivate
        ? prismaPrivada.incidenteFrio.count({
            where: {
              resueltoEn: null,
              equipo: {
                ubicacion: { sucursalId: branchId ?? { not: null } },
              },
            },
          })
        : db.incidenteFrio.count({ where: { resueltoEn: null } })
      : 0,
    canSeeRam
      ? db.casoRam.count({
          where: {
            ...accesoRam(pharmacy, user),
            estado: { in: ["REGISTRADA", "EN_REVISION", "LISTA"] },
          },
        })
      : 0,
    canSign && !("error" in reportRange)
      ? prismaPrivada.registroControlado.groupBy({
          by: ["sucursalId"],
          where: {
            sucursalId: branchId ?? { not: null },
            firmadoEn: null,
            creadoEn: { gte: reportRange.gte, lt: reportRange.lt },
          },
          _count: true,
          orderBy: { sucursalId: "asc" },
        })
      : [],
    !isPrivate && roleHasPermission(user.rol, "pos")
      ? db.dispensacion.count({
          where: {
            recetaId: null,
            solicitudes: { some: { pendiente: { gt: 0 } } },
          },
        })
      : 0,
  ]);
  const sanitary = quarantines.find(({ tipo }) => tipo === "SANITARIA");
  const temporary = quarantines.find(({ tipo }) => tipo === "TRANSITORIA");
  const expired = snapshot?.vencimientos.filter(({ dias }) => dias < 0) ?? [];
  const expiring = snapshot?.vencimientos.filter(({ dias }) => dias >= 0) ?? [];
  const [firstExpired] = expired;
  const [firstExpiring] = expiring;
  const firstLow = snapshot?.bajos[0];
  const pendingBranch = signatures[0]?.sucursalId;
  const alerts: Notificacion[] = [
    {
      ruta: "/dispensacion?vista=pendientes",
      titulo: "Dispensaciones con entrega pendiente",
      descripcion:
        "Revisa los saldos sin entregar en la bandeja de Dispensación.",
      cantidad: pendingDispensations,
      prioridad: "normal",
    },
    {
      ruta: "/retiro-de-mercado",
      titulo: "Retiros de mercado activos",
      descripcion: "Revisa los lotes afectados y el estado de su segregación.",
      cantidad: recalls,
      prioridad: "alta",
    },
    {
      ruta: "/cadena-de-frio",
      titulo: "Incidentes de cadena de frío abiertos",
      descripcion:
        "Revisa las lecturas fuera de rango y los productos afectados.",
      cantidad: cold,
      prioridad: "alta",
    },
    {
      ruta: "/productos-vencidos",
      titulo: "Lotes vencidos",
      descripcion: "Revisa los lotes que aún registran existencias.",
      detalle: firstExpired
        ? `${firstExpired.nombre} · lote ${firstExpired.lote}`
        : undefined,
      cantidad: expired.length,
      prioridad: "alta",
    },
    {
      ruta: "/cuarentena-sanitaria",
      titulo: "Casos en cuarentena sanitaria",
      descripcion: "Revisa los casos que siguen sin resolución.",
      cantidad: sanitary?._count ?? 0,
      prioridad: "alta",
    },
    {
      ruta: "/farmacovigilancia",
      titulo: "Casos de farmacovigilancia pendientes",
      descripcion: "Revisa los casos por evaluar o notificar en la simulación.",
      cantidad: ram,
      prioridad: "normal",
    },
    {
      ruta: pendingBranch
        ? `/libro-controlados?pendientes=1&sucursal=${pendingBranch}`
        : "/libro-controlados?pendientes=1",
      titulo: "Registros de controlados sin firma",
      descripcion:
        signatures.length > 1
          ? `Hay pendientes en ${signatures.length} sucursales. Puedes cambiar de sucursal en el libro.`
          : "Revisa los movimientos pendientes de firma del período del libro.",
      cantidad: signatures.reduce((total, row) => total + row._count, 0),
      prioridad: "normal",
    },
    {
      ruta: "/segregar-productos",
      titulo: "Lotes próximos a vencer",
      descripcion: "Revisa los lotes dentro del plazo de alerta configurado.",
      detalle: firstExpiring
        ? `${firstExpiring.nombre} · lote ${firstExpiring.lote} · ${firstExpiring.dias === 0 ? "vence hoy" : `vence en ${firstExpiring.dias} d`}`
        : undefined,
      cantidad: expiring.length,
      prioridad: "normal",
    },
    {
      ruta: "/stocks-y-lotes",
      titulo: "Productos con stock bajo",
      descripcion: "Revisa los productos en o por debajo del mínimo de stock.",
      detalle: firstLow
        ? `${firstLow.nombre} · ${firstLow.cantidad} disponibles / mínimo ${firstLow.minimo}`
        : undefined,
      cantidad: snapshot?.bajos.length ?? 0,
      prioridad: "normal",
    },
    {
      ruta: "/cuarentena-transitoria",
      titulo: "Casos en cuarentena transitoria",
      descripcion: "Revisa los casos pendientes de evaluación o resolución.",
      cantidad: temporary?._count ?? 0,
      prioridad: "normal",
    },
    {
      ruta: "/compras",
      titulo: "Órdenes de compra atrasadas",
      descripcion:
        "Revisa las órdenes con recepción pendiente después de la fecha esperada.",
      cantidad: orders,
      prioridad: "normal",
    },
  ];
  return Response.json(
    alerts.filter(({ cantidad }) => cantidad > 0),
    { headers },
  );
});
