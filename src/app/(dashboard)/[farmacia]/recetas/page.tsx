import Link from "next/link";
import { connection } from "next/server";
import { AdjuntosProtegidos } from "@/components/adjuntos-protegidos";
import { AyudaModulo } from "@/components/ayuda-modulo";
import { registrarEvento } from "@/lib/auditoria/eventos";
import { requirePharmacySection } from "@/lib/auth/pharmacy-permissions";
import {
  type PharmacyParams,
  resolvePharmacy,
} from "@/lib/auth/pharmacy-scope";
import { prismaPrivada } from "@/lib/db/prisma-privada";
import {
  branchAssignmentMessage,
  branchScope,
} from "@/lib/private/branch-access";
import { roleHasPermission } from "@/lib/private/permissions";
import { recetasEnSucursal } from "@/lib/private/recetas";
import { etiquetaTipoReceta, hoyChile } from "@/lib/validation/recetas";
import { SinPermiso } from "../_components/solo-asistencial";
import styles from "./recetas.module.css";

export const instant = false;
const fecha = new Intl.DateTimeFormat("es-CL", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "America/Santiago",
});
const dia = (d: Date) => d.toISOString().slice(0, 10);

export default async function RecetasPage({
  params,
  searchParams,
}: PharmacyParams & { searchParams: Promise<{ q?: string; tipo?: string }> }) {
  const pharmacy = await resolvePharmacy(params);
  const user = await requirePharmacySection(pharmacy, "/recetas");
  if (pharmacy !== "privada")
    return (
      <section className="pos-shell">
        <header className="pos-header">
          <div>
            <h1>
              Recetas
              <AyudaModulo modulo="recetas" />
            </h1>
            <span>
              Disponible en Farmacia Privada. Las recetas de la red pública se
              gestionarán en el módulo de dispensación asistencial.
            </span>
          </div>
        </header>
      </section>
    );
  const sucursalId = branchScope(user);
  if (sucursalId === 0) return <SinPermiso texto={branchAssignmentMessage} />;
  const alcance = recetasEnSucursal(sucursalId);
  await connection();
  const { q = "", tipo = "" } = await searchParams;
  const busqueda = q.trim().slice(0, 120);
  const tipoFiltro = ["SIMPLE", "RETENIDA", "CHEQUE"].includes(tipo)
    ? (tipo as "SIMPLE" | "RETENIDA" | "CHEQUE")
    : undefined;
  const puedeVerRechazos =
    roleHasPermission(user.rol, "recetas") ||
    roleHasPermission(user.rol, "recetas_validar");
  const [recetas, conteo, rechazos] = await Promise.all([
    prismaPrivada.receta.findMany({
      where: {
        AND: [alcance],
        tipo: tipoFiltro,
        ...(busqueda && {
          OR: [
            { pacienteRut: { contains: busqueda, mode: "insensitive" } },
            { pacienteNombre: { contains: busqueda, mode: "insensitive" } },
            { medicoRut: { contains: busqueda, mode: "insensitive" } },
            { medicoNombre: { contains: busqueda, mode: "insensitive" } },
            { folio: { contains: busqueda, mode: "insensitive" } },
            {
              referenciaDocumento: { contains: busqueda, mode: "insensitive" },
            },
            ...(/^\d{1,10}$/.test(busqueda) && Number(busqueda) <= 2_147_483_647
              ? [{ id: Number(busqueda) }]
              : []),
          ],
        }),
      },
      orderBy: { id: "desc" },
      take: 200,
      include: {
        lineas: { orderBy: { id: "asc" } },
        detalles: {
          select: {
            id: true,
            ventaId: true,
            cantidad: true,
            nombreProducto: true,
            medicamento: { select: { nombre: true } },
          },
        },
      },
    }),
    prismaPrivada.receta.groupBy({
      by: ["tipo"],
      where: alcance,
      _count: true,
    }),
    puedeVerRechazos
      ? prismaPrivada.rechazoReceta.findMany({
          where: {
            sucursalId,
            referenciaDocumento: busqueda
              ? { contains: busqueda, mode: "insensitive" }
              : undefined,
          },
          orderBy: { id: "desc" },
          take: 50,
        })
      : [],
  ]);
  await registrarEvento(prismaPrivada, pharmacy, user.id, {
    accion: "CONSULTAR",
    entidad: "RECETA",
    sucursalId,
    motivo: "LISTADO",
    datos: { cantidad: recetas.length + rechazos.length },
  });
  const puedeVerAdjuntos = roleHasPermission(user.rol, "adjuntos_protegidos");
  const puedeAdjuntar =
    roleHasPermission(user.rol, "pos") &&
    roleHasPermission(user.rol, "recetas_validar");
  const total = (t: string) => conteo.find((c) => c.tipo === t)?._count ?? 0;
  const hoy = hoyChile();

  return (
    <section className="pos-shell">
      <header className="pos-header">
        <div>
          <h1>
            Recetas
            <AyudaModulo modulo="recetas" />
          </h1>
          <span>
            Consulta las recetas revisadas en el POS, su referencia de archivo y
            el saldo de cada presentación.
          </span>
        </div>
      </header>
      <div className="pos-metrics">
        <div>
          <small>Simples</small>
          <strong>{total("SIMPLE")}</strong>
        </div>
        <div>
          <small>Retenidas</small>
          <strong>{total("RETENIDA")}</strong>
        </div>
        <div>
          <small>Cheque</small>
          <strong>{total("CHEQUE")}</strong>
        </div>
        <div>
          <small>Total registradas</small>
          <strong>{conteo.reduce((n, c) => n + c._count, 0)}</strong>
        </div>
      </div>
      <section className="pos-panel">
        <form className={styles.filtros} action="/privada/recetas">
          <label>
            Buscar por número, RUT, nombre, folio o referencia
            <input name="q" defaultValue={busqueda} maxLength={120} />
          </label>
          <label>
            Tipo
            <select name="tipo" defaultValue={tipoFiltro ?? ""}>
              <option value="">Todas</option>
              <option value="SIMPLE">Simple</option>
              <option value="RETENIDA">Retenida</option>
              <option value="CHEQUE">Cheque</option>
            </select>
          </label>
          <button type="submit">Buscar</button>
          {(busqueda || tipoFiltro) && (
            <Link href="/privada/recetas">Limpiar</Link>
          )}
        </form>
        {recetas.length ? (
          <div className={styles.scroll}>
            <table className={styles.tabla}>
              <thead>
                <tr>
                  <th>Registro</th>
                  <th>Tipo</th>
                  <th>Documento y revisión</th>
                  <th>Paciente</th>
                  <th>Médico</th>
                  <th>Emisión</th>
                  <th>Vigencia</th>
                  <th>Presentaciones y saldo</th>
                  <th>Ventas</th>
                </tr>
              </thead>
              <tbody>
                {recetas.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <strong>#{r.id}</strong>
                      <small>{fecha.format(r.creadaEn)}</small>
                    </td>
                    <td>
                      {etiquetaTipoReceta[r.tipo]}
                      <small>
                        {r.origen === "DIGITAL" ? "Digital" : "Física"}
                      </small>
                    </td>
                    <td>
                      {r.folio && <small>Folio {r.folio}</small>}
                      {r.referenciaDocumento ? (
                        <>
                          <small>{r.referenciaDocumento}</small>
                          <small>Revisada por usuario #{r.registradaPor}</small>
                        </>
                      ) : (
                        <small>Registro histórico</small>
                      )}
                      {r.observaciones && <small>{r.observaciones}</small>}
                      {puedeVerAdjuntos && (
                        <AdjuntosProtegidos
                          farmacia={pharmacy}
                          tipo="RECETA"
                          entidadId={r.id}
                          puedeSubir={puedeAdjuntar}
                        />
                      )}
                    </td>
                    <td>
                      {r.pacienteNombre}
                      <small>{r.pacienteRut}</small>
                    </td>
                    <td>
                      {r.medicoNombre}
                      <small>{r.medicoRut}</small>
                    </td>
                    <td>{dia(r.fechaEmision)}</td>
                    <td>
                      {dia(r.vigenteHasta)}
                      {dia(r.vigenteHasta) < hoy && (
                        <small className={styles.vencida}>Vencida</small>
                      )}
                    </td>
                    <td>
                      {r.lineas.length
                        ? r.lineas.map((linea) => (
                            <small key={linea.id}>
                              {linea.presentacion} · Prescritas{" "}
                              {linea.cantidadPrescrita} · Entregadas{" "}
                              {linea.cantidadDispensada} · Saldo{" "}
                              {linea.cantidadPrescrita -
                                linea.cantidadDispensada}
                            </small>
                          ))
                        : r.detalles.map((d) => (
                            <small key={d.id}>
                              {d.cantidad} ×{" "}
                              {d.nombreProducto ?? d.medicamento.nombre}
                            </small>
                          ))}
                    </td>
                    <td>
                      {r.ventaId || r.detalles.length
                        ? [
                            ...new Set([
                              ...(r.ventaId ? [r.ventaId] : []),
                              ...r.detalles.map((d) => d.ventaId),
                            ]),
                          ].map((id) => (
                            <small key={id}>
                              <Link
                                href={`/privada/historial-y-reportes/${id}`}
                              >
                                #{id}
                              </Link>
                            </small>
                          ))
                        : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="pos-empty">
            {busqueda || tipoFiltro
              ? "No hay recetas que coincidan con la búsqueda."
              : "Todavía no se han registrado recetas. Revísalas desde el POS."}
          </p>
        )}
        <p className="pos-footnote">Se muestran las últimas 200 recetas.</p>
      </section>
      {rechazos.length > 0 && (
        <section className="pos-panel" aria-labelledby="rechazos-recetas">
          <h2 id="rechazos-recetas">Rechazos de recetas</h2>
          <div className={styles.scroll}>
            <table className={styles.tabla}>
              <thead>
                <tr>
                  <th>Registro</th>
                  <th>Referencia</th>
                  <th>Motivo</th>
                  <th>Revisó</th>
                </tr>
              </thead>
              <tbody>
                {rechazos.map((rechazo) => (
                  <tr key={rechazo.id}>
                    <td>{fecha.format(rechazo.creadaEn)}</td>
                    <td>{rechazo.referenciaDocumento}</td>
                    <td>{rechazo.motivo}</td>
                    <td>Usuario #{rechazo.revisadaPor}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </section>
  );
}
