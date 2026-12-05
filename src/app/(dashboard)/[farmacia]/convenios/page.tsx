import { connection } from "next/server";
import { AyudaModulo } from "@/components/ayuda-modulo";
import { requirePharmacySection } from "@/lib/auth/pharmacy-permissions";
import {
  type PharmacyParams,
  resolvePharmacy,
} from "@/lib/auth/pharmacy-scope";
import { listarConvenios } from "@/lib/private/convenios";
import { Convenios } from "./_components/convenios";

export const instant = false;

export default async function ConveniosPage({ params }: PharmacyParams) {
  const pharmacy = await resolvePharmacy(params);
  const user = await requirePharmacySection(pharmacy, "/convenios");
  if (pharmacy !== "privada")
    return (
      <section className="pos-shell">
        <header className="pos-header">
          <div>
            <h1>
              Convenios
              <AyudaModulo modulo="convenios" />
            </h1>
            <span>
              Disponible en Farmacia Privada. En la red pública la entrega es
              sin costo bajo programas de salud.
            </span>
          </div>
        </header>
      </section>
    );
  await connection();
  return (
    <Convenios
      inicial={await listarConvenios()}
      canDelete={user.rol.nombre === "Administrador"}
    />
  );
}
