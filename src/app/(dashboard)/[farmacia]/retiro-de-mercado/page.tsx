import { connection } from "next/server";
import { requirePharmacySection } from "@/lib/auth/pharmacy-permissions";
import {
  type PharmacyParams,
  resolvePharmacy,
} from "@/lib/auth/pharmacy-scope";
import { prismaPrivada as db } from "@/lib/db/prisma-privada";
import { canOperate } from "@/lib/fefo";
import { alertasRetiro } from "@/lib/private/abastecimiento";
import { RetiroAsistencial } from "./_components/retiro-asistencial";
import { RetiroMercado } from "./_components/retiro-mercado";

export const instant = false;

export default async function RetiroDeMercadoPage({ params }: PharmacyParams) {
  const pharmacy = await resolvePharmacy(params);
  const user = await requirePharmacySection(pharmacy, "/retiro-de-mercado");
  await connection();
  if (pharmacy === "asistencial")
    return (
      <RetiroAsistencial
        puedeRegistrar={canOperate(user, "inventario_liberar")}
      />
    );
  const [alertas, productos] = await Promise.all([
    alertasRetiro(),
    db.medicamento.findMany({
      where: { lotes: { some: {} } },
      orderBy: { nombre: "asc" },
      select: {
        id: true,
        nombre: true,
        concentracion: true,
        lotes: {
          orderBy: { fechaVencimiento: "asc" },
          select: { numeroLote: true, estado: true },
        },
      },
    }),
  ]);
  return (
    <RetiroMercado
      alertas={alertas}
      productos={productos.map((p) => ({
        id: p.id,
        nombre: p.concentracion ? `${p.nombre} · ${p.concentracion}` : p.nombre,
        lotes: p.lotes.map((l) => ({
          numero: l.numeroLote,
          retirado: l.estado === "RETIRADO_ALERTA",
        })),
      }))}
    />
  );
}
