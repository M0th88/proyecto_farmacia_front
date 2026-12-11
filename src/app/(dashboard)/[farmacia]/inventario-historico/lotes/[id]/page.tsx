import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { FormularioTrazabilidadAsistencial } from "@/components/formulario-trazabilidad-asistencial";
import g from "@/components/gestion.module.css";
import { registrarEvento } from "@/lib/auditoria/eventos";
import { resolvePharmacy } from "@/lib/auth/pharmacy-scope";
import { requirePharmacyUser } from "@/lib/auth/session";
import { prismaAsistencial as db } from "@/lib/db/prisma-asistencial";
import { canOperate } from "@/lib/fefo";
import { fechaVencimientoAsistencial } from "@/lib/private/stock-dates";
import { SinPermiso } from "../../../_components/solo-asistencial";

export const instant = false;
const fecha = new Intl.DateTimeFormat("es-CL", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "America/Santiago",
});
const limite = 50;
function cursor(valor?: string) {
  const id = Number(valor);
  return Number.isInteger(id) && id > 0 && id <= 2_147_483_647
    ? { lt: id }
    : undefined;
}
function pagina<T extends { id: number }>(
  datos: T[],
  parametro: string,
  ancla: string,
) {
  const siguiente = datos[limite - 1]?.id;
  return (
    datos.length > limite && (
      <Link href={`?${parametro}=${siguiente}#${ancla}`}>Ver anteriores</Link>
    )
  );
}

export default async function TrazabilidadLotePage({
  params,
  searchParams,
}: {
  params: Promise<{ farmacia: string; id: string }>;
  searchParams: Promise<{ mov?: string; entrega?: string; ingreso?: string }>;
}) {
  const pharmacy = await resolvePharmacy(params);
  const user = await requirePharmacyUser(pharmacy);
  if (pharmacy !== "asistencial") notFound();
  const inventario = canOperate(user, "inventario");
  if (!inventario && !canOperate(user, "indicadores"))
    return <SinPermiso texto="Tu rol no puede consultar la trazabilidad." />;
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0 || id > 2_147_483_647) notFound();
  await connection();
  const autoriza = inventario && canOperate(user, "inventario_liberar");
  const verEntregas = autoriza && canOperate(user, "pos");
  const { mov, entrega, ingreso } = await searchParams;
  const lote = await db.lote.findUnique({
    where: { id },
    include: {
      medicamento: { select: { nombre: true, frioMinimo: true } },
      retiro: true,
      stocks: { include: { ubicacion: { select: { nombre: true } } } },
      _count: { select: { dispensados: true } },
      remesas: {
        where: { id: cursor(ingreso) },
        orderBy: { id: "desc" },
        take: limite + 1,
        include: { remesa: true },
      },
      movimientos: {
        where: { id: cursor(mov) },
        orderBy: { id: "desc" },
        take: limite + 1,
      },
    },
  });
  if (!lote) notFound();
  const entregas = verEntregas
    ? await db.dispensacionDetalle.findMany({
        where: { loteId: id, id: cursor(entrega) },
        orderBy: { id: "desc" },
        take: limite + 1,
        include: {
          dispensacion: {
            include: { paciente: { select: { nombre: true, rut: true } } },
          },
          correcciones: { orderBy: { id: "asc" } },
        },
      })
    : [];
  if (verEntregas)
    await registrarEvento(db, "asistencial", user.id, {
      accion: "CONSULTAR",
      entidad: "DISPENSACION",
      motivo: "HISTORIAL",
      datos: { registroId: id },
    });
  const [ubicaciones, usuarios] = await Promise.all([
    db.ubicacionInventario.findMany({
      orderBy: { nombre: "asc" },
      select: { id: true, nombre: true },
    }),
    db.usuario.findMany({
      where: {
        id: {
          in: [
            ...new Set([
              ...lote.movimientos.flatMap((m) => m.usuarioId ?? []),
              ...lote.remesas.flatMap((r) => r.remesa.usuarioId ?? []),
              ...entregas.flatMap((d) => d.dispensacion.usuarioId ?? []),
              ...entregas.flatMap((d) =>
                d.correcciones.map((c) => c.usuarioId),
              ),
            ]),
          ],
        },
      },
      select: { id: true, nombre: true, apellido: true },
    }),
  ]);
  const nombres = new Map(
    usuarios.map((u) => [
      u.id,
      [u.nombre, u.apellido].filter(Boolean).join(" "),
    ]),
  );
  const lugares = new Map(ubicaciones.map((u) => [u.id, u.nombre]));
  const actor = (id: number | null) =>
    id === null
      ? "Sin actor registrado"
      : (nombres.get(id) ?? `Usuario #${id}`);
  return (
    <section className="pos-shell">
      <header className="pos-header">
        <div>
          <Link href="/asistencial/stocks-y-lotes">Stocks y Lotes</Link>
          <h1>Trazabilidad del lote {lote.numeroLote}</h1>
          <p>
            {lote.medicamento.nombre} · Vence{" "}
            {fechaVencimientoAsistencial(lote.fechaVencimiento)}
          </p>
          {lote.retiro && (
            <p role="status">Retirado del mercado · {lote.retiro.referencia}</p>
          )}
        </div>
      </header>
      <section className="pos-panel">
        <h2>Existencias por ubicación</h2>
        {lote.stocks.length ? (
          <ul>
            {lote.stocks.map((s) => {
              const aptas = s.cantidad - s.cantidadBloqueada;
              const destinos = ubicaciones.filter(
                (u) => u.id !== s.ubicacionId,
              );
              return (
                <li key={s.id}>
                  {s.ubicacion.nombre} · {s.cantidad} unidades físicas ·{" "}
                  {s.cantidadBloqueada} en cuarentena
                  {autoriza &&
                    aptas > 0 &&
                    destinos.length > 0 &&
                    !lote.retiro &&
                    lote.medicamento.frioMinimo === null && (
                      <FormularioTrazabilidadAsistencial
                        titulo="Registrar traslado"
                        accion="TRASLADAR"
                        datos={{ stockId: s.id }}
                        campos={[
                          {
                            nombre: "destinoId",
                            etiqueta: "Ubicación de destino",
                            entero: true,
                            opciones: destinos.map((u) => ({
                              valor: u.id,
                              texto: u.nombre,
                            })),
                          },
                          {
                            nombre: "cantidad",
                            etiqueta: "Unidades a trasladar",
                            entero: true,
                            max: aptas,
                          },
                          { nombre: "motivo", etiqueta: "Motivo del traslado" },
                        ]}
                      />
                    )}
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="pos-empty">Sin existencias registradas.</p>
        )}
      </section>
      <section className="pos-panel" id="remesas">
        <h2>Remesas de origen</h2>
        {lote.remesas.length ? (
          <ul>
            {lote.remesas.slice(0, limite).map((r) => (
              <li key={r.id}>
                Guía {r.remesa.guia} · {r.remesa.proveedor} ·{" "}
                {lugares.get(r.ubicacionId) ?? `Ubicación #${r.ubicacionId}`} ·{" "}
                {r.cantidad} unidades · {fecha.format(r.remesa.recibidaEn)}
                {" · "}
                {actor(r.remesa.usuarioId)}
              </li>
            ))}
          </ul>
        ) : (
          <p className="pos-empty">Sin remesas vinculadas.</p>
        )}
        {pagina(lote.remesas, "ingreso", "remesas")}
      </section>
      <section className="pos-panel" id="entregas">
        <h2>Entregas afectadas</h2>
        {!verEntregas ? (
          <p>
            {lote._count.dispensados} líneas de entrega. El detalle requiere
            permiso de dispensación y liberación de inventario.
          </p>
        ) : entregas.length ? (
          <ul>
            {entregas.slice(0, limite).map((d) => (
              <li key={d.id}>
                <b>Entrega #{d.dispensacionId}</b> ·{" "}
                {fecha.format(d.dispensacion.creadaEn)} ·{" "}
                {d.dispensacion.paciente.nombre} ({d.dispensacion.paciente.rut})
                · {lugares.get(d.ubicacionId) ?? `Ubicación #${d.ubicacionId}`}
                {" · "}
                {actor(d.dispensacion.usuarioId)}
                <p>
                  {d.cantidad} unidades originales · {d.cantidadCorregida}{" "}
                  corregidas · {d.cantidad - d.cantidadCorregida} netas
                </p>
                {d.correcciones.length > 0 && (
                  <ul>
                    {d.correcciones.map((c) => (
                      <li key={c.id}>
                        #{c.id} · {c.cantidad} unidades a{" "}
                        {c.destino === "REINGRESO" ? "reingreso" : "cuarentena"}{" "}
                        · {c.motivo} · {actor(c.usuarioId)} ·{" "}
                        {fecha.format(c.creadoEn)}
                      </li>
                    ))}
                  </ul>
                )}
                {d.cantidadCorregida < d.cantidad && (
                  <FormularioTrazabilidadAsistencial
                    titulo="Corregir entrega con devolución física"
                    accion="CORREGIR"
                    datos={{ detalleId: d.id }}
                    campos={[
                      {
                        nombre: "cantidad",
                        etiqueta: "Unidades recuperadas",
                        entero: true,
                        max: d.cantidad - d.cantidadCorregida,
                      },
                      {
                        nombre: "destino",
                        etiqueta: "Destino de las unidades",
                        opciones: [
                          {
                            valor: "CUARENTENA",
                            texto: "Cuarentena sanitaria",
                          },
                          ...(!lote.retiro &&
                          lote.medicamento.frioMinimo === null
                            ? [
                                {
                                  valor: "REINGRESO",
                                  texto: "Reingreso tras comprobar aptitud",
                                },
                              ]
                            : []),
                        ],
                      },
                      { nombre: "motivo", etiqueta: "Motivo de la corrección" },
                    ]}
                  />
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="pos-empty">Sin entregas vinculadas.</p>
        )}
        {pagina(entregas, "entrega", "entregas")}
      </section>
      <section className="pos-panel" id="movimientos">
        <h2>Movimientos</h2>
        {lote.movimientos.length ? (
          <div className={g.scroll}>
            <table className={g.tabla}>
              <thead>
                <tr>
                  <th>Fecha</th>
                  <th>Origen</th>
                  <th>Ubicación</th>
                  <th>Unidades</th>
                  <th>Rótulo registrado</th>
                  <th>Actor y motivo</th>
                </tr>
              </thead>
              <tbody>
                {lote.movimientos.slice(0, limite).map((m) => (
                  <tr key={m.id}>
                    <td>{fecha.format(m.creadoEn)}</td>
                    <td>{m.origen?.replaceAll("_", " ") ?? m.tipo}</td>
                    <td>
                      {m.ubicacionRotulo ?? "Sin ubicación registrada"}
                      {m.destinoRotulo && ` → ${m.destinoRotulo}`}
                    </td>
                    <td>{m.tipo === "SALIDA" ? -m.cantidad : m.cantidad}</td>
                    <td>
                      {m.numeroLoteRotulo ?? "Sin copia histórica"}
                      {m.vencimientoRotulo &&
                        ` · ${fechaVencimientoAsistencial(m.vencimientoRotulo)}`}
                    </td>
                    <td>
                      {actor(m.usuarioId)} · {m.motivo}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="pos-empty">Sin movimientos registrados.</p>
        )}
        {pagina(lote.movimientos, "mov", "movimientos")}
      </section>
    </section>
  );
}
