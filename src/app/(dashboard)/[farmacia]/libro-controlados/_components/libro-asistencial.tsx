import Link from "next/link";
import { FormularioTrazabilidadAsistencial } from "@/components/formulario-trazabilidad-asistencial";
import g from "@/components/gestion.module.css";
import { prismaAsistencial as db } from "@/lib/db/prisma-asistencial";
import {
  clasesFiscalizadas,
  etiquetaControl,
  leyendaSimulacion,
} from "@/lib/types/controlados";

const fecha = new Intl.DateTimeFormat("es-CL", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "America/Santiago",
});

export async function LibroAsistencial({
  puedeClasificar,
  antes,
}: {
  puedeClasificar: boolean;
  antes?: string;
}) {
  const numero = Number(antes);
  const id =
    Number.isInteger(numero) && numero > 0 && numero <= 2_147_483_647
      ? { lt: numero }
      : undefined;
  const [movimientos, productos] = await Promise.all([
    db.movimientoStock.findMany({
      where: { id, controlLegal: { in: [...clasesFiscalizadas] } },
      orderBy: { id: "desc" },
      take: 51,
      include: {
        lote: { select: { medicamento: { select: { nombre: true } } } },
        dispensacionDetalle: {
          select: {
            dispensacionId: true,
            revisionControl: { select: { referencia: true, documento: true } },
          },
        },
      },
    }),
    db.medicamento.findMany({
      where: {
        OR: [
          { controlLegal: { in: [...clasesFiscalizadas] } },
          { condicionVenta: { in: ["RECETA_CHEQUE", "RECETA_RETENIDA"] } },
        ],
      },
      orderBy: { nombre: "asc" },
      select: {
        id: true,
        nombre: true,
        concentracion: true,
        condicionVenta: true,
        controlLegal: true,
        fuenteControl: true,
        lotes: { select: { stocks: { select: { cantidad: true } } } },
      },
    }),
  ]);
  const actores = await db.usuario.findMany({
    where: {
      id: { in: [...new Set(movimientos.flatMap((m) => m.usuarioId ?? []))] },
    },
    select: { id: true, nombre: true, apellido: true },
  });
  const nombres = new Map(
    actores.map((a) => [
      a.id,
      [a.nombre, a.apellido].filter(Boolean).join(" "),
    ]),
  );
  return (
    <section className="pos-shell">
      <header className="pos-header">
        <div>
          <h1>Libro de Controlados</h1>
          <p>{leyendaSimulacion}</p>
        </div>
      </header>
      <section className="pos-panel">
        <h2>Clasificación y saldo físico</h2>
        {productos.length ? (
          <div className={g.scroll}>
            <table className={g.tabla}>
              <thead>
                <tr>
                  <th>Presentación</th>
                  <th>Condición de venta</th>
                  <th>Clasificación</th>
                  <th>Unidades físicas</th>
                  {puedeClasificar && <th>Acción</th>}
                </tr>
              </thead>
              <tbody>
                {productos.map((p) => (
                  <tr key={p.id}>
                    <td>
                      {p.nombre} {p.concentracion}
                    </td>
                    <td>{p.condicionVenta.replaceAll("_", " ")}</td>
                    <td>
                      {etiquetaControl[p.controlLegal]}
                      {p.fuenteControl && <small>{p.fuenteControl}</small>}
                    </td>
                    <td>
                      {p.lotes.reduce(
                        (n, l) =>
                          n + l.stocks.reduce((s, t) => s + t.cantidad, 0),
                        0,
                      )}
                    </td>
                    {puedeClasificar && (
                      <td>
                        <FormularioTrazabilidadAsistencial
                          titulo="Registrar clasificación"
                          accion="CLASIFICAR"
                          datos={{ medicamentoId: p.id }}
                          campos={[
                            {
                              nombre: "clase",
                              etiqueta: "Clasificación verificada",
                              opciones: [
                                ...(p.condicionVenta !== "RECETA_CHEQUE"
                                  ? [
                                      {
                                        valor: "NO_CONTROLADO",
                                        texto: etiquetaControl.NO_CONTROLADO,
                                      },
                                    ]
                                  : []),
                                ...clasesFiscalizadas.map((valor) => ({
                                  valor,
                                  texto: etiquetaControl[valor],
                                })),
                              ],
                            },
                            {
                              nombre: "referencia",
                              etiqueta: "Fuente de la clasificación",
                              max: 120,
                            },
                          ]}
                        />
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="pos-empty">
            Sin presentaciones para revisar. La condición de venta se administra
            en Productos y Empaques.
          </p>
        )}
      </section>
      <section className="pos-panel">
        <h2>Movimientos de productos controlados</h2>
        {movimientos.length ? (
          <div className={g.scroll}>
            <table className={g.tabla}>
              <thead>
                <tr>
                  <th>Fecha y movimiento</th>
                  <th>Presentación y lote</th>
                  <th>Ubicación</th>
                  <th>Unidades</th>
                  <th>Actor y respaldo</th>
                </tr>
              </thead>
              <tbody>
                {movimientos.slice(0, 50).map((m) => (
                  <tr key={m.id}>
                    <td>
                      {fecha.format(m.creadoEn)}
                      <small>{m.origen?.replaceAll("_", " ") ?? m.tipo}</small>
                    </td>
                    <td>
                      {m.lote.medicamento.nombre}
                      <small>{m.numeroLoteRotulo}</small>
                    </td>
                    <td>
                      {m.ubicacionRotulo}
                      {m.destinoRotulo && ` → ${m.destinoRotulo}`}
                    </td>
                    <td>{m.tipo === "SALIDA" ? -m.cantidad : m.cantidad}</td>
                    <td>
                      {m.usuarioId &&
                        (nombres.get(m.usuarioId) ?? `Usuario #${m.usuarioId}`)}
                      <small>
                        {m.dispensacionDetalle?.revisionControl?.referencia ??
                          m.motivo}
                      </small>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="pos-empty">Sin movimientos controlados registrados.</p>
        )}
        {movimientos.length > 50 && (
          <Link href={`?antes=${movimientos[49].id}`}>Ver anteriores</Link>
        )}
      </section>
    </section>
  );
}
