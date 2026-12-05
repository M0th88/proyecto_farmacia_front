import { registrarEvento } from "@/lib/auditoria/eventos";
import { pharmacyRoute } from "@/lib/auth/pharmacy-route";
import { getPharmacyUser } from "@/lib/auth/session";
import { roleHasPermission } from "@/lib/private/permissions";
import * as privada from "./_privada";

export const GET = pharmacyRoute(async (_request, pharmacy, db) => {
  const user = await getPharmacyUser(pharmacy);
  if (!user)
    return Response.json({ error: "Debes iniciar sesión." }, { status: 401 });
  if (!roleHasPermission(user.rol, "ventas"))
    return Response.json(
      { error: "Tu perfil no tiene permiso para esta operación." },
      { status: 403 },
    );
  if (pharmacy === "privada") return privada.GET();
  try {
    const ventas = await db.venta.findMany({
      take: 30,
      orderBy: { creadaEn: "desc" },
      include: {
        detalles: {
          include: {
            medicamento: { select: { nombre: true } },
            lote: { select: { numeroLote: true } },
          },
        },
      },
    });
    await registrarEvento(db, pharmacy, user.id, {
      accion: "CONSULTAR",
      entidad: "VENTA",
      motivo: "HISTORIAL",
      datos: { cantidad: ventas.length },
    });
    return Response.json(
      ventas.map((v) => ({
        id: v.id,
        creadaEn: v.creadaEn,
        metodoPago: v.metodoPago,
        total: Number(v.total),
        detalles: v.detalles.map((d) => ({
          nombre: d.medicamento.nombre,
          lote: d.lote.numeroLote,
          cantidad: d.cantidad,
          precioUnitario: Number(d.precioUnitario),
          subtotal: Number(d.subtotal),
        })),
      })),
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    console.error("Error al consultar el historial asistencial");
    return Response.json(
      { error: "No se pudo cargar el historial." },
      { status: 503 },
    );
  }
});

function historialSoloConsulta() {
  return Response.json(
    {
      error:
        "Las ventas asistenciales son de solo consulta. Registra las entregas en Dispensación.",
    },
    { status: 405, headers: { Allow: "GET, HEAD, OPTIONS" } },
  );
}

export const POST = pharmacyRoute(async (request, pharmacy) =>
  pharmacy === "privada" ? privada.POST(request) : historialSoloConsulta(),
);

export const PATCH = pharmacyRoute(async (request, pharmacy) =>
  pharmacy === "privada" ? privada.PATCH(request) : historialSoloConsulta(),
);

export const OPTIONS = pharmacyRoute(
  async (_request, pharmacy) =>
    new Response(null, {
      status: 204,
      headers: {
        Allow:
          pharmacy === "privada"
            ? "GET, HEAD, OPTIONS, PATCH, POST"
            : "GET, HEAD, OPTIONS",
      },
    }),
);
