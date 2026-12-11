import Link from "next/link";
import { z } from "zod";
import {
  fichaDesdePendiente,
  fichaPaciente,
  listarPendientes,
} from "@/lib/asistencial/dispensacion";
import { recetasPaciente } from "@/lib/asistencial/recetas";
import { registrarEvento } from "@/lib/auditoria/eventos";
import {
  type PharmacyParams,
  resolvePharmacy,
} from "@/lib/auth/pharmacy-scope";
import { requirePharmacyUser } from "@/lib/auth/session";
import { prismaAsistencial } from "@/lib/db/prisma-asistencial";
import { canOperate } from "@/lib/fefo";
import {
  problemaRecetaAsistencial,
  rutSchema,
} from "@/lib/validation/dispensacion";
import { hoyChile } from "@/lib/validation/recetas";
import { SinPermiso, SoloAsistencial } from "../_components/solo-asistencial";
import { Dispensacion } from "./_components/dispensacion";

import { RetomarPendiente } from "./_components/retomar-pendiente";

export const instant = false;

export default async function DispensacionPage({
  params,
  searchParams,
}: PharmacyParams & {
  searchParams: Promise<{
    rut?: string;
    pendiente?: string;
    vista?: string;
    antes?: string;
  }>;
}) {
  const pharmacy = await resolvePharmacy(params);
  const user = await requirePharmacyUser(pharmacy);
  if (pharmacy !== "asistencial")
    return <SoloAsistencial titulo="Dispensación" />;
  if (!canOperate(user, "pos"))
    return <SinPermiso texto="Tu rol no puede registrar dispensaciones." />;
  const { rut, pendiente, vista, antes } = await searchParams;
  if (vista === "pendientes") {
    const cursor = z.coerce
      .number()
      .int()
      .positive()
      .max(2_147_483_647)
      .safeParse(antes);
    const resultados = await listarPendientes(undefined, cursor.data);
    const pendientes = resultados.slice(0, 30);
    await registrarEvento(prismaAsistencial, "asistencial", user.id, {
      accion: "CONSULTAR",
      entidad: "DISPENSACION",
      motivo: "LISTADO",
      datos: { cantidad: pendientes.length },
    });
    const hoy = hoyChile();
    return (
      <section className="pos-shell">
        <header className="pos-header">
          <div>
            <h1>Pendientes de entrega</h1>
            <nav className="pos-accesos" aria-label="Accesos de dispensación">
              <Link href="/asistencial/dispensacion">
                Volver a Dispensación
              </Link>
              {cursor.success && (
                <Link href="?vista=pendientes">
                  Volver al inicio de la lista
                </Link>
              )}
            </nav>
          </div>
        </header>
        {pendientes.length === 0 && (
          <p className="pos-empty">No hay pendientes en esta página.</p>
        )}
        {pendientes.map((p) => {
          const vencida = problemaRecetaAsistencial(
            p.fechaReceta.toISOString().slice(0, 10),
            hoy,
          );
          return (
            <article className="pos-panel" key={p.id}>
              <div className="pos-title">
                <div>
                  <h2>
                    #{p.id} · {p.paciente.nombre}
                  </h2>
                  <p>
                    {p.programa.nombre} · {p.paciente.rut}
                  </p>
                </div>
                {vencida ? (
                  <span>Receta requiere revisión</span>
                ) : (
                  <Link
                    href={`/asistencial/dispensacion?pendiente=${p.id}`}
                    aria-label={`Retomar pendiente #${p.id}`}
                  >
                    Retomar
                  </Link>
                )}
              </div>
              <ul>
                {p.solicitudes.map((s) => (
                  <li key={s.medicamentoId}>
                    {s.medicamento.nombre} {s.medicamento.concentracion} ·{" "}
                    {s.pendiente} unidades
                  </li>
                ))}
              </ul>
            </article>
          );
        })}
        {resultados.length > 30 && (
          <Link href={`?vista=pendientes&antes=${pendientes.at(-1)?.id}`}>
            Ver anteriores
          </Link>
        )}
      </section>
    );
  }
  const valido = rutSchema("RUT").safeParse(rut ?? "");
  const id = z.coerce
    .number()
    .int()
    .positive()
    .max(2_147_483_647)
    .safeParse(pendiente).data;
  const ficha = id
    ? await fichaDesdePendiente(id)
    : valido.success
      ? await fichaPaciente(valido.data)
      : null;
  if (id)
    await registrarEvento(prismaAsistencial, "asistencial", user.id, {
      accion: "CONSULTAR",
      entidad: "DISPENSACION",
      entidadId: id,
      motivo: "FICHA",
      resultado: ficha?.pendientes.some((p) => p.id === id)
        ? "PERMITIDO"
        : "NO_ENCONTRADO",
    });
  if (id)
    return (
      <RetomarPendiente key={id} fichaInicial={ficha} pendienteInicial={id} />
    );

  const recetas = ficha ? await recetasPaciente(ficha.rut) : [];
  if (ficha)
    await registrarEvento(prismaAsistencial, "asistencial", user.id, {
      accion: "CONSULTAR",
      entidad: "PACIENTE",
      entidadId: ficha.id,
      motivo: "FICHA",
    });
  return (
    <Dispensacion
      key={ficha?.rut}
      fichaInicial={ficha}
      recetasIniciales={recetas}
      puedeControlar={canOperate(user, "controlados_firmar")}
    />
  );
}
