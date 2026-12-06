import { Download } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { comprobanteRetiro } from "@/lib/asistencial/comprobante-retiro";
import { registrarEvento } from "@/lib/auditoria/eventos";
import { resolvePharmacy } from "@/lib/auth/pharmacy-scope";
import { requirePharmacyUser } from "@/lib/auth/session";
import { prismaAsistencial } from "@/lib/db/prisma-asistencial";
import { canOperate } from "@/lib/fefo";
import { idRegistro } from "@/lib/types/auditoria";
import { SinPermiso } from "../../../_components/solo-asistencial";
import styles from "../../_components/comprobante-retiro.module.css";
import { ImprimirRetiro } from "../../_components/imprimir-retiro";

export const instant = false;

const fechaLocal = new Intl.DateTimeFormat("es-CL", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "America/Santiago",
});
const fechaReceta = new Intl.DateTimeFormat("es-CL", { timeZone: "UTC" });

export default async function ComprobantePage({
  params,
}: {
  params: Promise<{ farmacia: string; id: string }>;
}) {
  const farmacia = await resolvePharmacy(params);
  if (farmacia !== "asistencial") notFound();
  const usuario = await requirePharmacyUser(farmacia);
  if (!canOperate(usuario, "pos"))
    return (
      <SinPermiso texto="Tu rol no puede consultar comprobantes de retiro." />
    );

  const id = idRegistro.safeParse(Number((await params).id));
  if (!id.success) notFound();
  const retiro = await comprobanteRetiro(id.data);
  await registrarEvento(prismaAsistencial, farmacia, usuario.id, {
    accion: "CONSULTAR",
    entidad: "DISPENSACION",
    entidadId: id.data,
    motivo: "COMPROBANTE",
    resultado: retiro ? "PERMITIDO" : "NO_ENCONTRADO",
  });
  if (!retiro) notFound();

  return (
    <section className="pos-shell">
      <div className={styles.toolbar}>
        <Link href="/asistencial/dispensacion">Volver a Dispensación</Link>
        <div className={styles.actions}>
          <a
            className={styles.download}
            href={`/api/asistencial/dispensaciones/${retiro.id}/comprobante`}
            download
          >
            <Download size={17} aria-hidden="true" />
            Descargar PDF
          </a>
          <ImprimirRetiro />
        </div>
      </div>
      <article className={styles.document} aria-labelledby="titulo-comprobante">
        <header>
          <p>Farmacia Asistencial</p>
          <h1 id="titulo-comprobante">
            {retiro.huboEntrega
              ? "Comprobante de retiro"
              : "Constancia sin entrega"}{" "}
            #{retiro.id}
          </h1>
          <time dateTime={retiro.creadaEn.toISOString()}>
            {fechaLocal.format(retiro.creadaEn)}
          </time>
        </header>
        <dl className={styles.metadata}>
          <div>
            <dt>Paciente</dt>
            <dd>
              {retiro.paciente.nombre} · {retiro.paciente.rut}
            </dd>
          </div>
          <div>
            <dt>Programa</dt>
            <dd>{retiro.programa.nombre}</dd>
          </div>
          <div>
            <dt>Receta</dt>
            <dd>
              {retiro.folioReceta || "Sin folio"} ·{" "}
              {fechaReceta.format(retiro.fechaReceta)}
            </dd>
          </div>
          <div>
            <dt>Profesional</dt>
            <dd>{retiro.medicoNombre}</dd>
          </div>
          {retiro.huboEntrega && (
            <div>
              <dt>Retiró</dt>
              <dd>
                {retiro.retiraNombre
                  ? `${retiro.retiraNombre} (${retiro.retiraParentesco ?? "tercero"})`
                  : "Titular"}
              </dd>
            </div>
          )}
          {retiro.pendienteId && (
            <div>
              <dt>Solicitud de origen</dt>
              <dd>#{retiro.pendienteId}</dd>
            </div>
          )}
        </dl>
        <div className={styles.table}>
          <table aria-label="Medicamentos de la operación">
            <thead>
              <tr>
                <th scope="col">Medicamento</th>
                <th scope="col">Prescritas</th>
                <th scope="col">Solicitadas</th>
                <th scope="col">Entregadas</th>
                <th scope="col">Saldo después de la operación</th>
              </tr>
            </thead>
            <tbody>
              {retiro.lineas.map((linea) => (
                <tr key={linea.medicamentoId}>
                  <th scope="row">
                    {linea.nombre}
                    {linea.indicacion && <small>{linea.indicacion}</small>}
                  </th>
                  <td>{linea.prescrita ?? "—"}</td>
                  <td>{linea.solicitada ?? "—"}</td>
                  <td>{linea.entregada}</td>
                  <td>{linea.pendiente ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p>Documento interno no tributario. No reemplaza la receta.</p>
      </article>
    </section>
  );
}
