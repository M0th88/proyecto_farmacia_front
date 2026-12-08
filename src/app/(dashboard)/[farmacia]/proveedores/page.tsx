import { connection } from "next/server";
import { requirePharmacySection } from "@/lib/auth/pharmacy-permissions";
import {
  type PharmacyParams,
  resolvePharmacy,
} from "@/lib/auth/pharmacy-scope";
import { prismaPrivada as db } from "@/lib/db/prisma-privada";
import { EmptyPrivateSection } from "../_components/empty-private-section";
import { Proveedores } from "./_components/proveedores";

export const instant = false;

export default async function ProveedoresPage({ params }: PharmacyParams) {
  const pharmacy = await resolvePharmacy(params);
  await requirePharmacySection(pharmacy, "/proveedores");
  if (pharmacy !== "privada")
    return <EmptyPrivateSection params={params} title="Proveedores" />;
  await connection();
  const proveedores = await db.proveedor.findMany({
    orderBy: [{ activo: "desc" }, { razonSocial: "asc" }],
    include: {
      _count: {
        select: {
          ordenes: true,
          rechazos: { where: { estado: "PENDIENTE" } },
        },
      },
    },
  });
  return (
    <Proveedores
      proveedores={proveedores.map((p) => ({
        id: p.id,
        rut: p.rut,
        razonSocial: p.razonSocial,
        nombreFantasia: p.nombreFantasia ?? "",
        contacto: p.contacto ?? "",
        celular: p.celular ?? "",
        telefono: p.telefono ?? "",
        email: p.email ?? "",
        direccion: p.direccion ?? "",
        activo: p.activo,
        ordenes: p._count.ordenes,
        rechazosPendientes: p._count.rechazos,
      }))}
    />
  );
}
