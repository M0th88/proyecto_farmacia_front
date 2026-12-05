import Link from "next/link";
import { connection } from "next/server";
import { AyudaModulo } from "@/components/ayuda-modulo";
import { pharmacies } from "@/lib/auth/pharmacies";
import { requirePharmacySection } from "@/lib/auth/pharmacy-permissions";
import {
  type PharmacyParams,
  resolvePharmacy,
} from "@/lib/auth/pharmacy-scope";
import { pharmacyDb } from "@/lib/db/pharmacy-db";
import { prismaPrivada } from "@/lib/db/prisma-privada";
import { turnoActual, turnosCerrados } from "@/lib/private/abastecimiento";
import {
  branchAssignmentMessage,
  branchScope,
} from "@/lib/private/branch-access";
import { roleHasPermission } from "@/lib/private/permissions";

import { mediosPago } from "@/lib/types/punto-de-venta";
import { pesos } from "@/lib/validation/punto-de-venta";
import { SinPermiso } from "../_components/solo-asistencial";
import { TurnoCaja } from "./_components/turno-caja";

export const instant = false;
const diaChile = (fecha: Date) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Santiago",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(fecha);

export default async function CajaDelDiaPage({ params }: PharmacyParams) {
  const pharmacy = await resolvePharmacy(params);
  const user = await requirePharmacySection(pharmacy, "/caja-del-dia");
  const sucursalId = pharmacy === "privada" ? branchScope(user) : undefined;
  if (sucursalId === 0) return <SinPermiso texto={branchAssignmentMessage} />;
  const puedeUsarPos = roleHasPermission(user.rol, "pos");
  const puedeVerHistorial = roleHasPermission(user.rol, "ventas");
  await connection();
  const ahora = new Date();
  const hoy = diaChile(ahora);
  const ventas = (
    await pharmacyDb(pharmacy).venta.findMany({
      where: {
        ...(pharmacy === "privada" && { estado: "CONFIRMADA", sucursalId }),
        creadaEn: { gte: new Date(ahora.getTime() - 48 * 60 * 60 * 1000) },
      },
      select: { creadaEn: true, metodoPago: true, total: true },
    })
  ).filter((v) => diaChile(v.creadaEn) === hoy);
  const metodos = Object.keys(mediosPago) as (keyof typeof mediosPago)[];
  const sumas = metodos.map((m) => ({
    metodo: m,
    total: ventas
      .filter((v) => v.metodoPago === m)
      .reduce((n, v) => n + Number(v.total), 0),
    cantidad: ventas.filter((v) => v.metodoPago === m).length,
  }));
  const total = sumas.reduce((n, m) => n + m.total, 0);
  const devolucionesHoy =
    pharmacy === "privada"
      ? (
          await prismaPrivada.devolucionCliente.findMany({
            where: {
              venta: { sucursalId },
              creadoEn: {
                gte: new Date(ahora.getTime() - 48 * 60 * 60 * 1000),
              },
            },
            select: { creadoEn: true, monto: true },
          })
        ).filter((d) => diaChile(d.creadoEn) === hoy)
      : [];
  const reembolsado = devolucionesHoy.reduce((n, d) => n + Number(d.monto), 0);
  return (
    <section className="pos-shell">
      <header className="pos-header">
        <div>
          <h1>
            Caja del Día
            <AyudaModulo modulo="caja-del-dia" />
          </h1>
          <span>
            {pharmacy === "privada"
              ? "Resumen de las ventas internas registradas hoy en Chile."
              : "Consulta de ventas asistenciales registradas en esta fecha."}
          </span>
          {(puedeUsarPos || puedeVerHistorial) && (
            <nav className="pos-accesos" aria-label="Accesos de caja">
              {puedeUsarPos && (
                <Link href={pharmacies[pharmacy].operation.href}>
                  {pharmacy === "privada" ? "Ir al POS" : "Ir a Dispensación"}
                </Link>
              )}
              {puedeVerHistorial && (
                <Link
                  href={`/${pharmacy}/historial-y-reportes#operaciones-recientes`}
                >
                  Historial de ventas
                </Link>
              )}
            </nav>
          )}
        </div>
      </header>
      <div className="pos-metrics">
        <div>
          <small>Ventas hoy</small>
          <strong>{pesos(total)}</strong>
        </div>
        <div>
          <small>Tickets</small>
          <strong>{ventas.length}</strong>
        </div>
        <div>
          <small>Ticket promedio</small>
          <strong>{pesos(ventas.length ? total / ventas.length : 0)}</strong>
        </div>
        <div>
          <small>Fecha</small>
          <strong>{hoy}</strong>
        </div>
      </div>
      <div className="pos-grid">
        {pharmacy === "privada" && (
          <section className="pos-panel">
            <h2>Devoluciones y saldo del día</h2>
            <p>
              {devolucionesHoy.length} devoluciones · Reembolsado hoy:{" "}
              <strong>{pesos(reembolsado)}</strong>
            </p>
            <p>
              Ventas de hoy menos reembolsos de hoy:{" "}
              <strong>{pesos(total - reembolsado)}</strong>
            </p>
            <p>
              Los reembolsos pueden corresponder a ventas de días anteriores. El
              efectivo del turno se calcula con sus egresos.
            </p>
            <Link href="/privada/devoluciones-de-clientes">
              Consultar devoluciones de clientes
            </Link>
          </section>
        )}
        <section className="pos-panel">
          <div className="pos-title">
            <div>
              <small>MEDIOS DE PAGO</small>
              <h2>Distribución de cobros</h2>
            </div>
          </div>
          {sumas.map((m) => (
            <div className="pos-total" key={m.metodo}>
              <span>
                {mediosPago[m.metodo]} · {m.cantidad} ventas
              </span>
              <strong>{pesos(m.total)}</strong>
            </div>
          ))}
        </section>
        {pharmacy === "privada" && (
          <TurnoCaja
            turno={await turnoActual(user.id)}
            historial={
              await turnosCerrados(
                sucursalId === undefined ? undefined : user.id,
              )
            }
            puedeOperar={roleHasPermission(user.rol, "caja")}
          />
        )}
      </div>
    </section>
  );
}
