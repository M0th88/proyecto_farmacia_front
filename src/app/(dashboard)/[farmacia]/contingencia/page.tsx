import { requirePharmacySection } from "@/lib/auth/pharmacy-permissions";
import {
  type PharmacyParams,
  resolvePharmacy,
} from "@/lib/auth/pharmacy-scope";
import { puedeConciliar } from "@/lib/contingencia/conciliacion";
import { pharmacyDb } from "@/lib/db/pharmacy-db";
import {
  branchAssignmentMessage,
  branchScope,
} from "@/lib/private/branch-access";
import { SinPermiso } from "../_components/solo-asistencial";
import { ImportarContingencia } from "./_components/importar-contingencia";

export const instant = false;
const fecha = new Intl.DateTimeFormat("es-CL", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "America/Santiago",
});

export default async function Contingencia({ params }: PharmacyParams) {
  const farmacia = await resolvePharmacy(params);
  const user = await requirePharmacySection(farmacia, "/contingencia");
  const sucursalId = farmacia === "privada" ? branchScope(user) : undefined;
  if (sucursalId === 0) return <SinPermiso texto={branchAssignmentMessage} />;
  if (!puedeConciliar(user))
    return (
      <SinPermiso texto="La conciliación requiere también permiso para operar el POS o Dispensación." />
    );
  const registros = await pharmacyDb(farmacia).registroContingencia.findMany({
    where: { sucursalId },
    orderBy: { id: "desc" },
    take: 50,
  });
  return (
    <section className="pos-shell">
      <header className="pos-header">
        <div>
          <h1>Contingencia</h1>
          <p>
            Concilia {farmacia === "privada" ? "las ventas" : "las entregas"}{" "}
            anotadas durante una caída.
          </p>
        </div>
      </header>
      <section className="pos-panel">
        <h2>Durante una caída</h2>
        <ol>
          <li>
            Numera cada operación y registra la fecha y hora original. Usa el
            mismo folio en todas las filas de esa operación.
          </li>
          <li>
            Anota el producto, la ubicación, el lote físico y las unidades.{" "}
            {farmacia === "privada"
              ? "Incluye el pago y el total."
              : "Incluye la referencia del paciente, el programa y la receta."}
          </li>
          <li>
            Al volver el sistema, busca las operaciones que pudieron quedar
            guardadas al cortarse la conexión. Indica su número en{" "}
            <code>operacion_existente</code> para vincularlas.
          </li>
          <li>
            Guarda el archivo como CSV UTF-8 separado por punto y coma. Escribe
            la fecha y hora con su desfase, por ejemplo{" "}
            <code>2026-12-05T10:30:00-03:00</code>.
          </li>
        </ol>
      </section>
      <ImportarContingencia farmacia={farmacia} />
      <section className="pos-panel">
        <h2>Últimos folios conciliados</h2>
        {registros.length ? (
          <ul>
            {registros.map((r) => (
              <li key={r.id}>
                {r.folio} · {fecha.format(r.ocurridaEn)} · Operación #
                {r.operacionId} · Conciliada el {fecha.format(r.conciliadaEn)}
              </li>
            ))}
          </ul>
        ) : (
          <p className="pos-empty">Todavía no hay operaciones conciliadas.</p>
        )}
      </section>
    </section>
  );
}
