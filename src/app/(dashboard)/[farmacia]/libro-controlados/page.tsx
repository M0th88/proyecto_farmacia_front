import { connection } from "next/server";
import { AyudaModulo } from "@/components/ayuda-modulo";
import { requirePharmacySection } from "@/lib/auth/pharmacy-permissions";
import {
  type PharmacyParams,
  resolvePharmacy,
} from "@/lib/auth/pharmacy-scope";
import { canOperate } from "@/lib/fefo";
import { registrosLibro, resumenLibro } from "@/lib/private/controlados";
import { LibroControlados } from "./_components/libro-controlados";

export const instant = false;

export default async function LibroControladosPage({
  params,
  searchParams,
}: PharmacyParams & {
  searchParams: Promise<{ medicamento?: string; pendientes?: string }>;
}) {
  const pharmacy = await resolvePharmacy(params);
  const user = await requirePharmacySection(pharmacy, "/libro-controlados");
  if (pharmacy !== "privada")
    return (
      <section className="pos-shell">
        <header className="pos-header">
          <div>
            <h1>
              Libro de Controlados
              <AyudaModulo modulo="libro-controlados" />
            </h1>
            <span>
              Disponible en Farmacia Privada. La dispensación asistencial se
              registrará en su propio módulo.
            </span>
          </div>
        </header>
      </section>
    );
  await connection();
  const { medicamento, pendientes } = await searchParams;
  const medicamentoId = Number(medicamento) || undefined;
  const soloPendientes = pendientes === "1";
  const [resumen, registros] = await Promise.all([
    resumenLibro(),
    registrosLibro({ medicamentoId, soloPendientes }),
  ]);
  return (
    <LibroControlados
      resumen={resumen}
      registros={registros}
      filtro={{ medicamentoId, soloPendientes }}
      puedeFirmar={canOperate(user, "controlados_firmar")}
    />
  );
}
