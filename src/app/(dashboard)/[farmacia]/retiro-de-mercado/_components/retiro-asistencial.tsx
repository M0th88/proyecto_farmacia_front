import Link from "next/link";
import { FormularioTrazabilidadAsistencial } from "@/components/formulario-trazabilidad-asistencial";
import g from "@/components/gestion.module.css";
import { prismaAsistencial as db } from "@/lib/db/prisma-asistencial";
import { fechaVencimientoAsistencial } from "@/lib/private/stock-dates";

export async function RetiroAsistencial({
  puedeRegistrar,
}: {
  puedeRegistrar: boolean;
}) {
  const [alertas, lotes] = await Promise.all([
    db.retiroAsistencial.findMany({
      orderBy: { id: "desc" },
      include: {
        lote: {
          include: {
            medicamento: { select: { nombre: true } },
            _count: { select: { dispensados: true } },
          },
        },
      },
    }),
    puedeRegistrar
      ? db.lote.findMany({
          where: { retiro: null },
          orderBy: [{ medicamento: { nombre: "asc" } }, { numeroLote: "asc" }],
          select: {
            id: true,
            numeroLote: true,
            fechaVencimiento: true,
            medicamento: { select: { nombre: true } },
          },
        })
      : [],
  ]);
  return (
    <section className="pos-shell">
      <header className="pos-header">
        <div>
          <h1>Retiro de Mercado</h1>
          <p>
            Registra alertas de la simulación por presentación y lote. El
            bloqueo abarca todas sus ubicaciones.
          </p>
        </div>
      </header>
      {puedeRegistrar && lotes.length > 0 && (
        <section className="pos-panel">
          <FormularioTrazabilidadAsistencial
            titulo="Registrar alerta de retiro"
            accion="RETIRAR"
            campos={[
              {
                nombre: "loteId",
                etiqueta: "Medicamento y lote",
                entero: true,
                opciones: lotes.map((l) => ({
                  valor: l.id,
                  texto: `${l.medicamento.nombre} · ${l.numeroLote} · ${fechaVencimientoAsistencial(l.fechaVencimiento)}`,
                })),
              },
              {
                nombre: "referencia",
                etiqueta: "Referencia de la alerta",
                max: 120,
              },
              { nombre: "motivo", etiqueta: "Motivo del retiro" },
            ]}
          />
        </section>
      )}
      <section className="pos-panel">
        <h2>Lotes retirados</h2>
        {alertas.length ? (
          <div className={g.scroll}>
            <table className={g.tabla}>
              <thead>
                <tr>
                  <th>Medicamento y lote</th>
                  <th>Referencia</th>
                  <th>Motivo</th>
                  <th>Entregas afectadas</th>
                  <th>Acción</th>
                </tr>
              </thead>
              <tbody>
                {alertas.map((a) => (
                  <tr key={a.id}>
                    <td>
                      {a.lote.medicamento.nombre} · {a.lote.numeroLote}
                    </td>
                    <td>{a.referencia}</td>
                    <td>{a.motivo}</td>
                    <td>{a.lote._count.dispensados}</td>
                    <td>
                      <Link
                        href={`/asistencial/inventario-historico/lotes/${a.loteId}#entregas`}
                      >
                        Ver trazabilidad
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="pos-empty">Aún no hay alertas de retiro registradas.</p>
        )}
      </section>
    </section>
  );
}
