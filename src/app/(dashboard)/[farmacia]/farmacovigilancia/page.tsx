import Link from "next/link";
import { registrarEvento } from "@/lib/auditoria/eventos";
import { requirePharmacySection } from "@/lib/auth/pharmacy-permissions";
import {
  type PharmacyParams,
  resolvePharmacy,
} from "@/lib/auth/pharmacy-scope";
import { pharmacyDb } from "@/lib/db/pharmacy-db";
import { prismaPrivada } from "@/lib/db/prisma-privada";
import { accesoRam, esReferente } from "@/lib/farmacovigilancia/casos";
import {
  branchAssignmentMessage,
  branchScope,
} from "@/lib/private/branch-access";
import { roleHasPermission } from "@/lib/private/permissions";
import { idRegistro } from "@/lib/types/auditoria";
import { estadosRam, seriedadRam } from "@/lib/types/farmacovigilancia";
import { SinPermiso } from "../_components/solo-asistencial";
import { FormularioRam, GestionRam } from "./_components/casos-ram";
import styles from "./_components/casos-ram.module.css";

export const instant = false;
const fecha = new Intl.DateTimeFormat("es-CL", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "America/Santiago",
});
const estadoCaso = (estado: string) =>
  estadosRam[estado as keyof typeof estadosRam];

export default async function Farmacovigilancia({
  params,
  searchParams,
}: PharmacyParams & {
  searchParams: Promise<{ caso?: string; estado?: string; antes?: string }>;
}) {
  const farmacia = await resolvePharmacy(params);
  const user = await requirePharmacySection(farmacia, "/farmacovigilancia");
  const sucursalId = farmacia === "privada" ? branchScope(user) : undefined;
  if (sucursalId === 0) return <SinPermiso texto={branchAssignmentMessage} />;
  const acceso = accesoRam(farmacia, user);
  const db = pharmacyDb(farmacia);
  const query = await searchParams;
  const casoId = idRegistro.safeParse(Number(query.caso)).data;
  const cursor = idRegistro.safeParse(Number(query.antes)).data;
  const filtro = Object.keys(estadosRam).find((e) => e === query.estado);
  const href = `/${farmacia}/farmacovigilancia`;
  const [casos, caso, medicamentos, sucursales] = await Promise.all([
    db.casoRam.findMany({
      where: {
        ...acceso,
        estado: filtro,
        id: cursor ? { lt: cursor } : undefined,
      },
      orderBy: { id: "desc" },
      take: 51,
      select: {
        id: true,
        medicamentoNombre: true,
        numeroLote: true,
        sucursalId: true,
        estado: true,
        creadoEn: true,
      },
    }),
    casoId
      ? db.casoRam.findFirst({
          where: { ...acceso, id: casoId },
          include: { historial: { orderBy: { id: "desc" }, take: 100 } },
        })
      : null,
    db.medicamento.findMany({
      orderBy: { nombre: "asc" },
      select: {
        id: true,
        nombre: true,
        concentracion: true,
        formaFarmaceutica: true,
      },
    }),
    farmacia === "privada"
      ? prismaPrivada.sucursal.findMany({
          where: { id: sucursalId },
          orderBy: { nombre: "asc" },
          select: { id: true, nombre: true },
        })
      : [],
  ]);
  const gestionar = roleHasPermission(user.rol, "ram_gestionar");
  const referentes =
    caso && gestionar
      ? await db.usuario.findMany({
          where: {
            activo: true,
            OR: [
              { rol: { nombre: "Administrador" } },
              {
                rol: { permisos: { has: "ram_gestionar" } },
                ...(farmacia === "privada" && { sucursalId: caso.sucursalId }),
              },
            ],
          },
          select: { id: true, nombre: true, apellido: true },
          orderBy: { nombre: "asc" },
        })
      : [];
  const ver = casos.slice(0, 50);
  await registrarEvento(db, farmacia, user.id, {
    accion: "CONSULTAR",
    entidad: "CASO_RAM",
    entidadId: caso?.id,
    sucursalId: caso?.sucursalId ?? sucursalId,
    motivo: casoId ? "FICHA" : "LISTADO",
    resultado: casoId && !caso ? "NO_ENCONTRADO" : "PERMITIDO",
    datos: { cantidad: ver.length },
  });
  const opciones = medicamentos.map((m) => ({
    id: m.id,
    nombre: [m.nombre, m.concentracion, m.formaFarmaceutica]
      .filter(Boolean)
      .join(" · "),
  }));
  const responsable = caso && esReferente(caso, user);
  const autor = caso?.creadoPor === user.id;
  const puedeEditar =
    caso &&
    ((caso.estado === "REGISTRADA" && autor) ||
      (responsable &&
        ["REGISTRADA", "EN_REVISION", "LISTA"].includes(caso.estado)));
  return (
    <section className="pos-shell">
      <header className="pos-header">
        <div>
          <h1>Farmacovigilancia</h1>
          <p>
            Sospechas de reacciones adversas a medicamentos (RAM) · Simulación.
          </p>
        </div>
      </header>
      <FormularioRam
        farmacia={farmacia}
        opciones={opciones}
        sucursales={sucursales}
      />
      <section className="pos-panel">
        <form className={styles.acciones} action={href}>
          <label>
            Estado
            <select name="estado" defaultValue={filtro ?? ""}>
              <option value="">Todos</option>
              {Object.entries(estadosRam).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <button type="submit">Filtrar</button>
        </form>
        {ver.length > 0 ? (
          <div className={styles.tabla}>
            <table>
              <thead>
                <tr>
                  <th>Caso</th>
                  <th>Medicamento</th>
                  <th>Lote</th>
                  <th>Estado</th>
                  <th>Ingreso</th>
                </tr>
              </thead>
              <tbody>
                {ver.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <Link prefetch={false} href={`${href}?caso=${r.id}`}>
                        #{r.id}
                      </Link>
                    </td>
                    <td>{r.medicamentoNombre}</td>
                    <td>{r.numeroLote ?? "Pendiente"}</td>
                    <td>{estadoCaso(r.estado)}</td>
                    <td>{fecha.format(r.creadoEn)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="pos-empty">No hay casos para estos filtros.</p>
        )}
        {casos.length > 50 && (
          <Link
            prefetch={false}
            href={`${href}?${new URLSearchParams({ antes: String(ver[49].id), estado: filtro ?? "" })}`}
          >
            Ver casos anteriores
          </Link>
        )}
      </section>
      {casoId && !caso && <p role="status">El caso no está disponible.</p>}
      {caso && (
        <section className="pos-panel">
          <h2>
            Caso #{caso.id} · {estadoCaso(caso.estado)}
          </h2>
          <dl className={styles.datos}>
            <div>
              <dt>Paciente</dt>
              <dd>{caso.pacienteRef}</dd>
            </div>
            <div>
              <dt>Medicamento y lote</dt>
              <dd>
                {caso.medicamentoNombre} ·{" "}
                {caso.numeroLote ?? "Pendiente de confirmar"}
              </dd>
            </div>
            {caso.operacionId && (
              <div>
                <dt>{farmacia === "privada" ? "Venta" : "Dispensación"}</dt>
                <dd>
                  #{caso.operacionId}
                  {caso.detalleId ? ` · Detalle #${caso.detalleId}` : ""}
                </dd>
              </div>
            )}
            <div>
              <dt>Seriedad</dt>
              <dd>{seriedadRam[caso.seriedad as keyof typeof seriedadRam]}</dd>
            </div>
            <div>
              <dt>Reacción observada el {fecha.format(caso.observadaEn)}</dt>
              <dd>{caso.reaccion}</dd>
            </div>
            <div>
              <dt>Evolución y medidas</dt>
              <dd>{caso.evolucion || "Pendiente"}</dd>
            </div>
            {caso.notificadaEn && (
              <div>
                <dt>Evidencia de notificación simulada</dt>
                <dd>
                  {caso.evidenciaFolio ?? "Adjunto del caso"} ·{" "}
                  {fecha.format(caso.notificadaEn)} · Usuario #
                  {caso.notificadaPor}
                </dd>
              </div>
            )}
          </dl>
          {puedeEditar && (
            <FormularioRam
              farmacia={farmacia}
              opciones={opciones}
              sucursales={sucursales}
              caso={{
                ...caso,
                sucursalId: caso.sucursalId ?? undefined,
                numeroLote: caso.numeroLote ?? "",
                operacionId: caso.operacionId ?? undefined,
                detalleId: caso.detalleId ?? undefined,
                observadaEn: caso.observadaEn.toISOString(),
                conocidaEn: caso.conocidaEn.toISOString(),
                administradaEn: caso.administradaEn?.toISOString(),
                seriedad: caso.seriedad as keyof typeof seriedadRam,
              }}
            />
          )}
          <GestionRam
            key={caso.id}
            farmacia={farmacia}
            id={caso.id}
            version={caso.version}
            estado={caso.estado}
            referenteId={caso.referenteId}
            referentes={referentes.map((r) => ({
              id: r.id,
              nombre: [r.nombre, r.apellido].filter(Boolean).join(" "),
            }))}
            gestionar={gestionar}
            puedeOperar={!!responsable}
            puedeSeguir={!!(autor || responsable)}
            adjuntos={roleHasPermission(user.rol, "adjuntos_protegidos")}
          />
          <h3>Historial del caso</h3>
          <ol>
            {caso.historial.map((h) => (
              <li key={h.id}>
                {fecha.format(h.creadoEn)} · Usuario #{h.actorId} ·{" "}
                {h.accion.toLowerCase()}
                {h.detalle && ` · ${h.detalle}`}
              </li>
            ))}
          </ol>
        </section>
      )}
    </section>
  );
}
