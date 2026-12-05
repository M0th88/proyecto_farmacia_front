import Link from "next/link";
import { connection } from "next/server";
import { AdjuntosProtegidos } from "@/components/adjuntos-protegidos";
import buttons from "@/components/ui/ui.module.css";
import { requirePharmacySection } from "@/lib/auth/pharmacy-permissions";
import {
  type PharmacyParams,
  resolvePharmacy,
} from "@/lib/auth/pharmacy-scope";
import { pharmacyDb } from "@/lib/db/pharmacy-db";
import { prismaPrivada } from "@/lib/db/prisma-privada";
import { canOperate } from "@/lib/fefo";
import {
  branchAssignmentMessage,
  branchScope,
} from "@/lib/private/branch-access";
import { SinPermiso } from "../_components/solo-asistencial";
import styles from "./_components/cadena-de-frio.module.css";
import { AccionFrio } from "./_components/controles-frio";
import { CabeceraFrio, TablaFrio } from "./_components/vista-frio";

export const instant = false;
const fecha = new Intl.DateTimeFormat("es-CL", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "America/Santiago",
});
const tituloDecision: Record<string, string> = {
  LIBERAR: "Liberado",
  MANTENER: "Cuarentena mantenida",
  BAJA: "Baja confirmada",
};
const tituloLectura: Record<string, string> = {
  EQUIPO: "Equipo",
  RECEPCION: "Recepción",
  TRASPASO: "Traspaso",
};

export default async function CadenaDeFrioPage({
  params,
  searchParams,
}: PharmacyParams & { searchParams: Promise<{ incidente?: string }> }) {
  const farmacia = await resolvePharmacy(params);
  const user = await requirePharmacySection(farmacia, "/cadena-de-frio");
  const scope = farmacia === "privada" ? branchScope(user) : undefined;
  if (scope === 0) return <SinPermiso texto={branchAssignmentMessage} />;
  await connection();
  const db = pharmacyDb(farmacia);
  const ubicaciones =
    farmacia === "privada"
      ? (
          await prismaPrivada.ubicacionInventario.findMany({
            where: { sucursalId: scope ?? { not: null } },
            orderBy: { nombre: "asc" },
            select: {
              id: true,
              nombre: true,
              sucursal: { select: { nombre: true } },
            },
          })
        ).map((u) => ({
          id: u.id,
          nombre: `${u.nombre} · ${u.sucursal?.nombre}`,
        }))
      : await db.ubicacionInventario.findMany({
          orderBy: { nombre: "asc" },
          select: { id: true, nombre: true },
        });
  const ubicacion = { ubicacionId: { in: ubicaciones.map((u) => u.id) } };
  const q = Number((await searchParams).incidente);
  const seleccionado =
    Number.isInteger(q) && q > 0 && q <= 2_147_483_647 ? q : undefined;
  const detalleIncidente = {
    equipo: true,
    lecturas: { orderBy: { observadaEn: "asc" } },
    cuarentenas: {
      include: {
        stock: {
          include: {
            lote: { include: { medicamento: { select: { nombre: true } } } },
          },
        },
      },
    },
    decisiones: { orderBy: { id: "asc" } },
  } as const;
  const esAdmin = user.rol.nombre === "Administrador";
  const [equipos, productos, abiertas, cerradas, lecturas] = await Promise.all([
    db.equipoFrio.findMany({
      where: ubicacion,
      orderBy: { nombre: "asc" },
      include: {
        lecturas: {
          where: { origen: "EQUIPO" },
          orderBy: { observadaEn: "desc" },
          take: 1,
        },
        incidentes: {
          where: { origen: "EQUIPO", resueltoEn: null },
          select: { id: true },
          take: 1,
        },
      },
    }),
    esAdmin
      ? db.medicamento.findMany({
          where: { activo: true },
          orderBy: { nombre: "asc" },
          select: {
            id: true,
            nombre: true,
            concentracion: true,
            formaFarmaceutica: true,
            frioMinimo: true,
            frioMaximo: true,
            frioReferencia: true,
          },
        })
      : [],
    db.incidenteFrio.findMany({
      where: { equipo: ubicacion, resueltoEn: null },
      orderBy: { id: "desc" },
      include: detalleIncidente,
    }),
    db.incidenteFrio.findMany({
      where: {
        equipo: ubicacion,
        resueltoEn: { not: null },
        ...(seleccionado && { id: seleccionado }),
      },
      orderBy: { id: "desc" },
      take: 30,
      include: detalleIncidente,
    }),
    db.lecturaFrio.findMany({
      where: { equipo: ubicacion },
      orderBy: { id: "desc" },
      take: 50,
      include: {
        equipo: { select: { nombre: true } },
        stock: { select: { lote: { select: { numeroLote: true } } } },
      },
    }),
  ]);
  const incidentes = [...abiertas, ...cerradas];
  const nombreUbicacion = new Map(ubicaciones.map((u) => [u.id, u.nombre]));
  const puedeResolver = canOperate(user, "inventario_liberar");
  return (
    <section className="pos-shell">
      <CabeceraFrio />
      {(esAdmin || canOperate(user, "inventario_configurar")) && (
        <div className={styles.controles}>
          {canOperate(user, "inventario_configurar") && (
            <AccionFrio
              farmacia={farmacia}
              accion="EQUIPO"
              ubicaciones={ubicaciones.filter(
                (u) => !equipos.some((e) => e.ubicacionId === u.id),
              )}
            />
          )}
          {esAdmin && (
            <AccionFrio
              farmacia={farmacia}
              accion="PRODUCTO"
              productos={productos.map((p) => ({
                ...p,
                nombre: [p.nombre, p.concentracion, p.formaFarmaceutica]
                  .filter(Boolean)
                  .join(" · "),
              }))}
            />
          )}
          {farmacia === "privada" && (
            <Link
              href="/privada/sucursales-y-ubicaciones"
              className={`${buttons.button} ${buttons.outline}`}
            >
              Administrar ubicaciones
            </Link>
          )}
        </div>
      )}
      <section className="pos-panel">
        <h2>Equipos</h2>
        {equipos.length ? (
          <TablaFrio tipo="equipos">
            {equipos.map((eq) => {
              const ultima = eq.lecturas[0];
              const abierta = eq.incidentes[0];
              return (
                <tr key={eq.id}>
                  <td>
                    <strong>{eq.nombre}</strong>
                    <br />
                    {nombreUbicacion.get(eq.ubicacionId)}
                  </td>
                  <td>
                    {eq.minima} a {eq.maxima} °C
                  </td>
                  <td>
                    {ultima
                      ? `${ultima.minima} a ${ultima.maxima} °C · ${fecha.format(ultima.observadaEn)}`
                      : "Pendiente"}
                  </td>
                  <td>
                    {abierta ? (
                      <Link
                        className={styles.alerta}
                        href={`#incidente-${abierta.id}`}
                      >
                        Excursión abierta #{abierta.id}
                      </Link>
                    ) : ultima ? (
                      ultima.fueraDeRango ? (
                        "Última lectura fuera de rango"
                      ) : (
                        "En rango"
                      )
                    ) : (
                      "Sin lecturas"
                    )}
                  </td>
                  <td>
                    <AccionFrio
                      farmacia={farmacia}
                      accion="LECTURA"
                      equipoId={eq.id}
                    />
                  </td>
                </tr>
              );
            })}
          </TablaFrio>
        ) : (
          <p className="pos-empty">
            Todavía no hay equipos en estas ubicaciones.
          </p>
        )}
      </section>
      <section className="pos-panel">
        <h2>Incidentes</h2>
        {incidentes.length ? (
          <div className={styles.lista}>
            {incidentes.map((i) => (
              <details
                key={i.id}
                id={`incidente-${i.id}`}
                className={styles.registro}
                open={!i.resueltoEn || seleccionado === i.id}
              >
                <summary>
                  #{i.id} · {i.equipo.nombre} ·{" "}
                  {i.resueltoEn ? "Resuelto" : "Pendiente"}
                </summary>
                <p>
                  {i.motivo} · {fecha.format(i.creadoEn)} · Usuario #
                  {i.creadoPor}
                </p>
                {i.lecturas.map((l) => (
                  <p key={l.id}>
                    {fecha.format(l.observadaEn)} · {l.minima} a {l.maxima} °C
                    {l.fueraDeRango ? " · Fuera de rango" : " · En rango"} ·
                    Usuario #{l.registradaPor}
                    {l.referencia && ` · ${l.referencia}`}
                  </p>
                ))}
                <ul>
                  {i.cuarentenas.map((c) => (
                    <li key={c.id}>
                      {c.stock.lote.medicamento.nombre} · lote{" "}
                      {c.stock.lote.numeroLote} · {c.cantidad} unidades
                    </li>
                  ))}
                </ul>
                {i.decisiones.map((d) => (
                  <p key={d.id}>
                    <strong>{tituloDecision[d.decision] ?? d.decision}</strong>{" "}
                    · {d.motivo} · Respaldo {d.respaldo} · Usuario #
                    {d.usuarioId} · {fecha.format(d.creadaEn)}
                  </p>
                ))}
                {!i.resueltoEn && puedeResolver && (
                  <AccionFrio
                    farmacia={farmacia}
                    accion="DECISION"
                    incidenteId={i.id}
                  />
                )}
                {canOperate(user, "adjuntos_protegidos") && (
                  <AdjuntosProtegidos
                    farmacia={farmacia}
                    tipo="INCIDENTE_FRIO"
                    entidadId={i.id}
                    puedeSubir={puedeResolver}
                  />
                )}
              </details>
            ))}
          </div>
        ) : (
          <p className="pos-empty">
            Sin incidentes de cadena de frío registrados.
          </p>
        )}
        {seleccionado && (
          <Link href={`/${farmacia}/cadena-de-frio`}>
            Ver el historial reciente
          </Link>
        )}
      </section>
      <section className="pos-panel">
        <h2>Últimas lecturas</h2>
        {lecturas.length ? (
          <TablaFrio tipo="lecturas">
            {lecturas.map((l) => (
              <tr key={l.id}>
                <td>{fecha.format(l.observadaEn)}</td>
                <td>{l.equipo.nombre}</td>
                <td>
                  {tituloLectura[l.origen] ?? l.origen}
                  {l.stock && ` · ${l.stock.lote.numeroLote}`}
                </td>
                <td className={l.fueraDeRango ? styles.alerta : undefined}>
                  {l.minima} a {l.maxima} °C
                </td>
                <td>
                  {l.limiteMinimo} a {l.limiteMaximo} °C
                </td>
                <td>
                  Usuario #{l.registradaPor}
                  {l.referencia && ` · ${l.referencia}`}
                </td>
              </tr>
            ))}
          </TablaFrio>
        ) : (
          <p className="pos-empty">Sin lecturas registradas.</p>
        )}
      </section>
    </section>
  );
}
