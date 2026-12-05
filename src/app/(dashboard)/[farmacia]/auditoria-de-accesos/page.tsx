import Link from "next/link";
import buttons from "@/components/ui/ui.module.css";
import { registrarEvento } from "@/lib/auditoria/eventos";
import { requirePharmacySection } from "@/lib/auth/pharmacy-permissions";
import {
  type PharmacyParams,
  resolvePharmacy,
} from "@/lib/auth/pharmacy-scope";
import { pharmacyDb } from "@/lib/db/pharmacy-db";
import {
  branchAssignmentMessage,
  branchScope,
} from "@/lib/private/branch-access";
import {
  accionesAuditoria,
  entidadesAuditoria,
  idRegistro,
  resultadosAuditoria,
} from "@/lib/types/auditoria";
import { SinPermiso } from "../_components/solo-asistencial";
import styles from "./auditoria.module.css";

export const instant = false;

const pagina = 50;
const fecha = new Intl.DateTimeFormat("es-CL", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "America/Santiago",
});
const etiquetas: Record<string, string> = {
  PACIENTE: "Paciente",
  DISPENSACION: "Dispensación",
  CADENA_FRIO: "Cadena de frío",
  AUDITORIA: "Auditoría",
  REVISION_INVENTARIO: "Revisión de inventario",
  LIBRO_CONTROLADOS: "Libro de controlados",
  CONSULTAR: "Consulta",
  EXPORTAR: "Exportación",
  FIRMAR: "Firma",
  DESCARGAR: "Descarga",
  ADJUNTAR: "Carga de adjunto",
  CREAR: "Creación",
  ACTUALIZAR: "Actualización",
  ELIMINAR: "Eliminación",
  DECIDIR: "Decisión",
  NO_ENCONTRADO: "Sin resultado",
  APROBACION: "Aprobación",
  EXPORTACION: "Exportación",
  REVISION: "Revisión",
  CONCILIACION: "Conciliación",
  LIBERACION: "Liberación",
  ADMINISTRACION: "Administración",
  CLASIFICACION: "Clasificación",
  ANULACION: "Anulación",
};
const etiqueta = (clave: string) =>
  etiquetas[clave] ?? clave[0] + clave.slice(1).toLowerCase();
const campos: Record<string, string> = {
  cantidad: "Cantidad",
  formato: "Formato",
  tipoAdjunto: "Tipo de adjunto",
  registroId: "Registro relacionado",
  registros: "Registros relacionados",
  clasificacion: "Clasificación",
  rolAnterior: "Rol anterior",
  rolActual: "Rol actual",
  activoAnterior: "Estado anterior",
  activoActual: "Estado actual",
  sucursalAnterior: "Sucursal anterior",
  sucursalActual: "Sucursal actual",
  permisosAgregados: "Permisos agregados",
  permisosRetirados: "Permisos retirados",
};

export default async function AuditoriaDeAccesos({
  params,
  searchParams,
}: PharmacyParams & {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const farmacia = await resolvePharmacy(params);
  const user = await requirePharmacySection(farmacia, "/auditoria-de-accesos");
  const sucursalId = farmacia === "privada" ? branchScope(user) : undefined;
  if (sucursalId === 0) return <SinPermiso texto={branchAssignmentMessage} />;
  const filtros = await searchParams;
  const accion = accionesAuditoria.find((a) => a === filtros.accion);
  const entidad = entidadesAuditoria.find((e) => e === filtros.entidad);
  const resultado = resultadosAuditoria.find((r) => r === filtros.resultado);
  const anterior = idRegistro.safeParse(Number(filtros.antes)).data;
  const db = pharmacyDb(farmacia);
  const eventos = await db.eventoAuditoria.findMany({
    where: {
      establecimiento: farmacia,
      sucursalId,
      accion,
      entidad,
      resultado,
      id: anterior ? { lt: anterior } : undefined,
    },
    orderBy: { id: "desc" },
    take: pagina + 1,
  });
  const visibles = eventos.slice(0, pagina);
  const siguiente = new URLSearchParams();
  if (accion) siguiente.set("accion", accion);
  if (entidad) siguiente.set("entidad", entidad);
  if (resultado) siguiente.set("resultado", resultado);
  const href = `/${farmacia}/auditoria-de-accesos`;
  const inicio = siguiente.size ? `${href}?${siguiente}` : href;
  if (eventos.length > pagina)
    siguiente.set("antes", String(visibles[visibles.length - 1].id));
  await registrarEvento(db, farmacia, user.id, {
    accion: "CONSULTAR",
    entidad: "AUDITORIA",
    sucursalId,
    motivo: "LISTADO",
    datos: { cantidad: visibles.length },
  });

  return (
    <section className="pos-shell">
      <header className="pos-header">
        <div>
          <h1>Auditoría de accesos</h1>
          <p>
            Consulta la actividad registrada y los cambios de permisos de esta
            farmacia.
          </p>
        </div>
      </header>
      <section className="pos-panel">
        <form className={styles.filtros} action={href}>
          <label>
            Acción
            <select name="accion" defaultValue={accion ?? ""}>
              <option value="">Todas</option>
              {accionesAuditoria.map((a) => (
                <option key={a} value={a}>
                  {etiqueta(a)}
                </option>
              ))}
            </select>
          </label>
          <label>
            Entidad
            <select name="entidad" defaultValue={entidad ?? ""}>
              <option value="">Todas</option>
              {entidadesAuditoria.map((e) => (
                <option key={e} value={e}>
                  {etiqueta(e)}
                </option>
              ))}
            </select>
          </label>
          <label>
            Resultado
            <select name="resultado" defaultValue={resultado ?? ""}>
              <option value="">Todos</option>
              {resultadosAuditoria.map((r) => (
                <option key={r} value={r}>
                  {etiqueta(r)}
                </option>
              ))}
            </select>
          </label>
          <button
            type="submit"
            className={`${buttons.button} ${buttons.outline}`}
          >
            Filtrar
          </button>
          <Link href={href} prefetch={false}>
            Limpiar
          </Link>
        </form>
        {visibles.length ? (
          <div className={styles.tabla}>
            <table>
              <thead>
                <tr>
                  <th>Fecha y hora</th>
                  <th>Usuario</th>
                  {farmacia === "privada" && <th>Sucursal</th>}
                  <th>Acción</th>
                  <th>Entidad</th>
                  <th>Motivo</th>
                  <th>Resultado</th>
                  <th>Detalle</th>
                </tr>
              </thead>
              <tbody>
                {visibles.map((evento) => (
                  <tr key={evento.id}>
                    <td>{fecha.format(evento.creadoEn)}</td>
                    <td>#{evento.actorId}</td>
                    {farmacia === "privada" && (
                      <td>
                        {evento.sucursalId
                          ? `#${evento.sucursalId}`
                          : "General"}
                      </td>
                    )}
                    <td>{etiqueta(evento.accion)}</td>
                    <td>
                      {etiqueta(evento.entidad)} {evento.entidadId}
                    </td>
                    <td>{etiqueta(evento.motivo)}</td>
                    <td>{etiqueta(evento.resultado)}</td>
                    <td>
                      <details>
                        <summary>Ver evento #{evento.id}</summary>
                        <p>
                          Correlación <code>{evento.correlacion}</code>
                        </p>
                        <p>
                          Revisar conservación desde el{" "}
                          {fecha.format(evento.revisarDesde)}
                        </p>
                        {evento.datos &&
                          typeof evento.datos === "object" &&
                          !Array.isArray(evento.datos) && (
                            <dl>
                              {Object.entries(evento.datos)
                                .filter(([clave]) =>
                                  Object.hasOwn(campos, clave),
                                )
                                .map(([clave, valor]) => (
                                  <div key={clave}>
                                    <dt>{campos[clave]}</dt>
                                    <dd>
                                      {valor === null
                                        ? "Sin asignar"
                                        : typeof valor === "boolean"
                                          ? valor
                                            ? "Activo"
                                            : "Inactivo"
                                          : Array.isArray(valor)
                                            ? valor.join(", ") || "—"
                                            : String(valor)}
                                    </dd>
                                  </div>
                                ))}
                            </dl>
                          )}
                      </details>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="pos-empty">No hay eventos para estos filtros.</p>
        )}
        <nav aria-label="Páginas de auditoría" className={styles.paginacion}>
          {anterior && (
            <Link href={inicio} prefetch={false}>
              Eventos más recientes
            </Link>
          )}
          {eventos.length > pagina && (
            <Link href={`${href}?${siguiente}`} prefetch={false}>
              Eventos anteriores
            </Link>
          )}
        </nav>
      </section>
    </section>
  );
}
