import { pharmacyRoute } from "@/lib/auth/pharmacy-route";
import { getPharmacyUser } from "@/lib/auth/session";
import { roleHasPermission } from "@/lib/private/permissions";
import { stockDate, vencioEnAsistencial } from "@/lib/private/stock-dates";

import * as privada from "./_privada";

export const GET = pharmacyRoute(async (_request, pharmacy, db) => {
  const user = await getPharmacyUser(pharmacy);
  if (!user)
    return Response.json({ error: "Debes iniciar sesión." }, { status: 401 });
  if (!roleHasPermission(user.rol, "pos"))
    return Response.json(
      { error: "Tu perfil no tiene permiso para esta operación." },
      { status: 403 },
    );
  if (pharmacy === "privada") return privada.GET(_request);
  try {
    const medicamentos = await db.medicamento.findMany({
      where: { activo: true },
      include: {
        categoria: true,
        lotes: {
          where: { retiro: null },
          include: { stocks: true },
          orderBy: { fechaVencimiento: "asc" },
        },
      },
      orderBy: { nombre: "asc" },
    });
    const hoy = stockDate(new Date());
    return Response.json(
      medicamentos.map((m) => ({
        id: m.id,
        nombre: m.nombre,
        codigoBarra: m.codigoBarra,
        concentracion: m.concentracion,
        formaFarmaceutica: m.formaFarmaceutica,
        categoria: m.categoria?.nombre ?? "Sin categoría",
        precio: m.precioVenta === null ? null : Number(m.precioVenta),
        condicionVenta: m.condicionVenta,
        stockMinimo: m.stockMinimo,
        stock: m.lotes
          .filter((l) => !vencioEnAsistencial(l.fechaVencimiento, hoy))
          .reduce(
            (s, l) =>
              s +
              l.stocks.reduce(
                (n, x) => n + x.cantidad - x.cantidadBloqueada,
                0,
              ),
            0,
          ),
      })),
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("Catálogo privado:", error);
    return Response.json(
      { error: "No se pudo cargar el catálogo." },
      { status: 503 },
    );
  }
});
