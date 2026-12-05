"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { type FormEvent, useRef, useState } from "react";
import { AyudaModulo } from "@/components/ayuda-modulo";
import g from "@/components/gestion.module.css";
import { TableSkeleton } from "@/components/table-skeleton";
import { Button } from "@/components/ui/button";
import type { DatosDevolucion } from "@/lib/private/devoluciones-clientes";
import {
  devolucionClienteSchema,
  reembolsoParcial,
} from "@/lib/types/devoluciones-clientes";
import { type MedioPago, mediosPago } from "@/lib/types/punto-de-venta";
import { pesos } from "@/lib/validation/punto-de-venta";

import styles from "./devoluciones-clientes.module.css";

const headers = [
  "Producto",
  "Lote",
  "Vendidas",
  "Devueltas",
  "Cantidad a devolver",
];
export function DevolucionesClientes({
  ventaInicial,
  puedeDevolver,
  puedeCaja,
}: {
  ventaInicial?: number;
  puedeDevolver: boolean;
  puedeCaja: boolean;
}) {
  const [busqueda, setBusqueda] = useState(ventaInicial?.toString() ?? "");
  const [ventaId, setVentaId] = useState(ventaInicial);
  const [cantidades, setCantidades] = useState<Record<number, string>>({});
  const [metodo, setMetodo] = useState<MedioPago>(
    puedeCaja ? "EFECTIVO" : "TRANSFERENCIA",
  );
  const [ocupado, setOcupado] = useState(false);
  const [mensaje, setMensaje] = useState("");
  const [error, setError] = useState("");
  const intento = useRef<{ huella: string; clave: string } | null>(null);
  const queryClient = useQueryClient();
  const consulta = useQuery<DatosDevolucion>({
    queryKey: ["devoluciones-clientes", ventaId],
    enabled: !!ventaId,
    retry: false,
    queryFn: async () => {
      const r = await fetch(
        `/api/privada/devoluciones-clientes?ventaId=${ventaId}`,
        { cache: "no-store" },
      );
      const d = await r.json();
      if (!r.ok) throw new Error(d.error ?? "No se pudo consultar la venta.");
      return d;
    },
  });
  const venta = consulta.data;
  const seleccion =
    venta?.lineas.filter((l) => Number(cantidades[l.id]) > 0) ?? [];
  const monto = seleccion.reduce((n, l) => {
    const cantidad = Number(cantidades[l.id]);
    return Number.isInteger(cantidad) && cantidad <= l.cantidad - l.devueltas
      ? n + reembolsoParcial(l.centavosNetos, l.cantidad, l.devueltas, cantidad)
      : n;
  }, 0);
  const pendiente = venta?.lineas.some((l) => l.devueltas < l.cantidad);

  async function guardar(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (ocupado || !venta) return;
    const form = event.currentTarget;
    const campos = new FormData(form);
    const datos = {
      ventaId: venta.id,
      ubicacionId: Number(campos.get("ubicacionId")),
      motivo: campos.get("motivo"),
      metodoPago: metodo,
      referencia: campos.get("referencia"),
      confirmado: campos.get("confirmado") === "on",
      lineas: seleccion.map((l) => ({
        detalleVentaId: l.id,
        cantidad: Number(cantidades[l.id]),
      })),
    };
    const huella = JSON.stringify(datos);
    if (intento.current?.huella !== huella)
      intento.current = { huella, clave: crypto.randomUUID() };
    const parsed = devolucionClienteSchema.safeParse({
      ...datos,
      claveOperacion: intento.current.clave,
    });
    setError("");
    setMensaje("");
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Revisa los datos.");
      return;
    }
    setOcupado(true);
    try {
      const r = await fetch("/api/privada/devoluciones-clientes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
      });
      const d = await r.json();
      if (!r.ok)
        throw new Error(d.error ?? "No se pudo registrar la devolución.");
      setMensaje(
        `Devolución #${d.id} registrada. Reembolso: ${pesos(d.monto)}. Los productos quedaron pendientes de revisión, fuera del stock disponible.`,
      );
      setCantidades({});
      form.reset();
      intento.current = null;
      await Promise.all([
        consulta.refetch(),
        ...["fefo-control", "private-stock", "cuarentena", "turno-caja"].map(
          (key) => queryClient.invalidateQueries({ queryKey: [key] }),
        ),
      ]);
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "No se pudo confirmar. Reintenta la misma devolución.",
      );
    } finally {
      setOcupado(false);
    }
  }

  return (
    <section className="pos-shell">
      <header className="pos-header">
        <div>
          <h1>
            Devoluciones de clientes
            <AyudaModulo modulo="devoluciones-de-clientes" />
          </h1>
          <span>
            Consulta la venta, recibe los productos y registra el reembolso
            interno.
          </span>
        </div>
      </header>
      <form
        className={g.form}
        onSubmit={(e) => {
          e.preventDefault();
          const id = Number(busqueda);
          if (!Number.isInteger(id) || id <= 0 || id > 2_147_483_647) {
            setError("Ingresa un número de venta válido.");
            return;
          }
          setVentaId(id);
          setCantidades({});
          setError("");
          setMensaje("");
          intento.current = null;
          if (id === ventaId) void consulta.refetch();
        }}
      >
        <label>
          Número de venta
          <input
            type="number"
            min="1"
            max="2147483647"
            step="1"
            required
            value={busqueda}
            disabled={ocupado}
            onChange={(e) => setBusqueda(e.target.value)}
          />
        </label>
        <Button type="submit" disabled={ocupado || consulta.isFetching}>
          Consultar venta
        </Button>
      </form>
      {mensaje && <p role="status">{mensaje}</p>}
      {(error || consulta.error) && (
        <p className={g.error} role="alert">
          {error || consulta.error?.message}
        </p>
      )}
      {consulta.isFetching && <TableSkeleton headers={headers} />}
      {venta && !consulta.isFetching && (
        <>
          <section className="pos-panel">
            <h2>
              Venta #{venta.id} ·{" "}
              {venta.estado === "ANULADA" ? "Anulada" : "Confirmada"}
            </h2>
            <p>
              Pagado: {pesos(venta.total)} · Reembolsado:{" "}
              {pesos(venta.reembolsado)}
            </p>
            <Link href={`/privada/historial-y-reportes/${venta.id}`}>
              Ver comprobante de venta
            </Link>
            <p>
              El reembolso considera el descuento original. No repone el saldo
              de recetas ni reincorpora productos al stock vendible. Las
              devoluciones físicas anteriores también descuentan unidades
              disponibles para devolver.
            </p>
            <form
              onSubmit={guardar}
              className={`${g.form} ${styles.formulario}`}
            >
              <fieldset
                disabled={
                  ocupado ||
                  !puedeDevolver ||
                  venta.estado !== "CONFIRMADA" ||
                  !pendiente
                }
              >
                <legend>Productos recibidos del cliente</legend>
                <div className={g.scroll}>
                  <table className={g.tabla}>
                    <thead>
                      <tr>
                        {headers.map((h) => (
                          <th key={h}>{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {venta.lineas.map((l) => (
                        <tr key={l.id}>
                          <td>{l.nombre}</td>
                          <td>{l.lote}</td>
                          <td>{l.cantidad}</td>
                          <td>{l.devueltas}</td>
                          <td>
                            <input
                              aria-label={`Cantidad a devolver de ${l.nombre}, lote ${l.lote}`}
                              type="number"
                              min="0"
                              step="1"
                              max={Math.max(0, l.cantidad - l.devueltas)}
                              disabled={ocupado || l.cantidad <= l.devueltas}
                              value={cantidades[l.id] ?? ""}
                              onChange={(e) =>
                                setCantidades((c) => ({
                                  ...c,
                                  [l.id]: e.target.value,
                                }))
                              }
                            />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <label>
                  Ubicación de revisión
                  <select name="ubicacionId" required defaultValue="">
                    <option value="">Selecciona una ubicación</option>
                    {venta.ubicaciones.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.nombre}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Motivo
                  <textarea
                    name="motivo"
                    required
                    minLength={5}
                    maxLength={500}
                  />
                </label>
                <label>
                  Medio de reembolso
                  <select
                    value={metodo}
                    onChange={(e) => setMetodo(e.target.value as MedioPago)}
                  >
                    {Object.entries(mediosPago)
                      .filter(([key]) => key !== "EFECTIVO" || puedeCaja)
                      .map(([key, label]) => (
                        <option key={key} value={key}>
                          {label}
                        </option>
                      ))}
                  </select>
                </label>
                <label>
                  Referencia del reembolso
                  <input
                    name="referencia"
                    required
                    minLength={3}
                    maxLength={180}
                  />
                </label>
                <p>
                  Importe a devolver: <strong>{pesos(monto)}</strong>
                </p>
                <p>
                  {metodo === "EFECTIVO"
                    ? "Se registrará un egreso en tu turno abierto. Debe haber efectivo suficiente."
                    : "La devolución bancaria o del terminal se realiza fuera del sistema. Registra su referencia al completarla."}
                </p>
                <label>
                  <input name="confirmado" type="checkbox" required />
                  Confirmo la recepción física y el reembolso indicado.
                </label>
                <Button type="submit" disabled={ocupado || !seleccion.length}>
                  {ocupado ? "Registrando…" : "Confirmar devolución"}
                </Button>
              </fieldset>
            </form>
            {!puedeDevolver && <p>Tu cuenta solo tiene permiso de consulta.</p>}
            {!pendiente && (
              <p>
                Todos los productos de esta venta ya fueron recibidos en
                devolución.
              </p>
            )}
          </section>
          <section className="pos-panel">
            <h2>Historial de devoluciones</h2>
            {!venta.devoluciones.length ? (
              <p>No hay devoluciones con reembolso registradas.</p>
            ) : (
              venta.devoluciones.map((d) => (
                <article key={d.id} className={styles.historial}>
                  <h3>
                    Devolución #{d.id} · {pesos(d.monto)}
                  </h3>
                  <p>
                    {new Date(d.fecha).toLocaleString("es-CL")} ·{" "}
                    {mediosPago[d.metodoPago]} · Operador #{d.usuarioId}
                  </p>
                  <p>
                    {d.motivo} · Referencia: {d.referencia}
                  </p>
                  <ul>
                    {d.lineas.map((l) => (
                      <li key={l.detalleVentaId}>
                        {
                          venta.lineas.find((v) => v.id === l.detalleVentaId)
                            ?.nombre
                        }
                        : {l.cantidad} unidades · Revisión #{l.revisionId}
                      </li>
                    ))}
                  </ul>
                </article>
              ))
            )}
            <Link href="/privada/auditoria-fefo">
              Revisar productos recibidos en Auditoría FEFO
            </Link>
          </section>
        </>
      )}
    </section>
  );
}
