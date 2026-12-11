import { connection } from "next/server";
import { z } from "zod";
import { AyudaModulo } from "@/components/ayuda-modulo";
import { registrarEvento } from "@/lib/auditoria/eventos";
import { requirePharmacySection } from "@/lib/auth/pharmacy-permissions";
import {
  type PharmacyParams,
  resolvePharmacy,
} from "@/lib/auth/pharmacy-scope";
import { prismaPrivada } from "@/lib/db/prisma-privada";
import { canOperate } from "@/lib/fefo";
import {
  branchAssignmentMessage,
  branchScope,
} from "@/lib/private/branch-access";
import {
  catalogoControlados,
  registrosLibro,
  resumenLibro,
} from "@/lib/private/controlados";
import { rangoReporte } from "@/lib/private/reportes";
import { reportesSimulacion } from "@/lib/private/simulacion-controlados";
import { idLibro, leyendaSimulacion } from "@/lib/types/controlados";
import { SinPermiso } from "../_components/solo-asistencial";
import { ClasificarProducto } from "./_components/clasificar-producto";
import { LibroAsistencial } from "./_components/libro-asistencial";
import { LibroControlados } from "./_components/libro-controlados";
import styles from "./_components/libro-controlados.module.css";

export const instant = false;

export default async function LibroControladosPage({
  params,
  searchParams,
}: PharmacyParams & {
  searchParams: Promise<{
    medicamento?: string;
    pendientes?: string;
    sucursal?: string;
    desde?: string;
    hasta?: string;
    antes?: string;
  }>;
}) {
  const pharmacy = await resolvePharmacy(params);
  const user = await requirePharmacySection(pharmacy, "/libro-controlados");
  if (pharmacy === "asistencial") {
    await connection();
    return (
      <LibroAsistencial
        antes={(await searchParams).antes}
        puedeClasificar={canOperate(user, "controlados_firmar")}
      />
    );
  }
  const alcance = branchScope(user);
  if (alcance === 0) return <SinPermiso texto={branchAssignmentMessage} />;
  await connection();
  const { medicamento, pendientes, sucursal, desde, hasta } =
    await searchParams;
  const sucursales = await prismaPrivada.sucursal.findMany({
    where: { id: alcance },
    orderBy: { nombre: "asc" },
    select: { id: true, nombre: true },
  });
  const historico =
    alcance === undefined && (sucursal === "historico" || !sucursales.length);
  const local = historico
    ? null
    : (sucursales.find((s) => String(s.id) === sucursal) ?? sucursales[0]);
  if (!historico && !local)
    return (
      <SinPermiso texto="Se necesita una sucursal para consultar el libro." />
    );
  const sucursalId = local?.id ?? null;
  const seleccion = String(sucursalId ?? "historico");
  const puedeFirmar = canOperate(user, "controlados_firmar");
  const medicamentoId = idLibro.safeParse(Number(medicamento)).data;
  const soloPendientes = pendientes === "1";
  const validas =
    (!desde || z.iso.date().safeParse(desde).success) &&
    (!hasta || z.iso.date().safeParse(hasta).success);
  const periodo = validas
    ? rangoReporte(desde, hasta)
    : { error: "Ingresa fechas válidas." };
  const [resumen, registros, catalogo, simulacion] = await Promise.all([
    sucursalId ? resumenLibro(sucursalId) : [],
    "error" in periodo
      ? []
      : registrosLibro({ sucursalId, medicamentoId, soloPendientes, periodo }),
    puedeFirmar ? catalogoControlados() : [],
    sucursalId && !("error" in periodo)
      ? reportesSimulacion(sucursalId, periodo)
      : null,
  ]);
  await registrarEvento(prismaPrivada, pharmacy, user.id, {
    accion: "CONSULTAR",
    entidad: "LIBRO_CONTROLADOS",
    sucursalId,
    motivo: "LISTADO",
    datos: { cantidad: registros.length },
  });
  const descarga =
    sucursalId && !("error" in periodo)
      ? new URLSearchParams({
          sucursalId: String(sucursalId),
          desde: periodo.desde,
          hasta: periodo.hasta,
        })
      : null;
  return (
    <section className="pos-shell">
      <header className="pos-header">
        <div>
          <h1>
            Libro de Controlados
            <AyudaModulo modulo="libro-controlados" />
          </h1>
          <span>{leyendaSimulacion}</span>
        </div>
      </header>
      <form
        className={styles.filtroPeriodo}
        action="/privada/libro-controlados"
      >
        <label>
          Sucursal
          <select name="sucursal" defaultValue={seleccion}>
            {sucursales.map((s) => (
              <option key={s.id} value={s.id}>
                {s.nombre}
              </option>
            ))}
            {alcance === undefined && (
              <option value="historico">Histórico sin sucursal</option>
            )}
          </select>
        </label>
        <label>
          Desde{" "}
          <input
            type="date"
            name="desde"
            defaultValue={desde ?? periodo.desde}
            required
          />
        </label>
        <label>
          Hasta{" "}
          <input
            type="date"
            name="hasta"
            defaultValue={hasta ?? periodo.hasta}
            required
          />
        </label>
        <button className={styles.boton} type="submit">
          Consultar
        </button>
      </form>
      {"error" in periodo && <p role="alert">{periodo.error}</p>}
      {historico && (
        <p>
          Estos saldos se registraron antes de llevar el libro por sucursal.
        </p>
      )}
      {puedeFirmar && <ClasificarProducto productos={catalogo} />}
      <LibroControlados
        puedeVerAdjuntos={canOperate(user, "adjuntos_protegidos")}
        key={seleccion}
        resumen={resumen}
        registros={registros}
        filtro={{
          medicamentoId,
          soloPendientes,
          sucursal: seleccion,
          desde: periodo.desde,
          hasta: periodo.hasta,
        }}
        sucursalId={sucursalId}
        puedeFirmar={puedeFirmar}
      />
      {simulacion && descarga && (
        <section className="pos-panel">
          <h2>Vista previa SCEP simulado</h2>
          <p>{simulacion[0].subtitulo}</p>
          <p>
            {simulacion[1].filas.length} movimientos en el período. Los folios y
            respaldos se muestran arriba en Movimientos.
          </p>
          <div className={styles.tablaScroll}>
            <table className={styles.tabla}>
              <thead>
                <tr>
                  {simulacion[0].columnas.map((c) => (
                    <th key={c.clave}>{c.titulo}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {simulacion[0].filas.map((f, i) => (
                  <tr key={i}>
                    {simulacion[0].columnas.map((c) => (
                      <td key={c.clave}>{String(f[c.clave] ?? "")}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <a
            href={`/api/privada/libro-controlados/simulacion?${descarga}`}
            className={styles.boton}
          >
            Descargar Excel de simulación
          </a>
        </section>
      )}
    </section>
  );
}
