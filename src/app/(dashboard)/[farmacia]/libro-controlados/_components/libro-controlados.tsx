"use client";

import { AlertTriangle, CheckCircle2, PenLine } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useRef, useState } from "react";
import { AdjuntosProtegidos } from "@/components/adjuntos-protegidos";
import { Modal } from "@/components/ui/modal";
import type {
  RegistroLibro,
  ResumenControlado,
} from "@/lib/private/controlados";
import {
  etiquetaControl,
  etiquetasLibro,
  tipoDelta,
} from "@/lib/types/controlados";
import styles from "./libro-controlados.module.css";

async function enviar(url: string, body: unknown) {
  const r = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error ?? "No se pudo completar la acción.");
  return data;
}

export function LibroControlados({
  resumen,
  registros,
  filtro,
  sucursalId,
  puedeFirmar,
  puedeVerAdjuntos,
}: {
  resumen: ResumenControlado[];
  registros: RegistroLibro[];
  filtro: {
    medicamentoId?: number;
    soloPendientes: boolean;
    sucursal: string;
    desde?: string;
    hasta?: string;
  };
  sucursalId: number | null;
  puedeFirmar: boolean;
  puedeVerAdjuntos: boolean;
}) {
  const router = useRouter();
  const id = useId();
  const [mensaje, setMensaje] = useState<{ ok: boolean; texto: string }>();
  const [ocupado, setOcupado] = useState(false);
  const [seleccion, setSeleccion] = useState<number[]>([]);
  const [firmando, setFirmando] = useState(false);
  const [password, setPassword] = useState("");
  const [movimiento, setMovimiento] = useState<ResumenControlado | null>(null);
  const [tipoMov, setTipoMov] = useState<
    "APERTURA" | "AJUSTE" | "DESTRUCCION" | "ROBO" | "PERDIDA"
  >("APERTURA");
  const [cantidad, setCantidad] = useState("");
  const [detalle, setDetalle] = useState("");
  const [stockId, setStockId] = useState(0);
  const [referencia, setReferencia] = useState("");
  const intento = useRef<{ datos: string; clave: string } | null>(null);
  const baja = tipoMov !== "APERTURA" && tipoMov !== "AJUSTE";

  const descuadres = resumen.filter((r) => r.diferencia);
  const pendientes = resumen.reduce((n, r) => n + r.pendientesFirma, 0);
  const sinFirmar = registros.filter((r) => !r.firmadoEn);
  const idsSeleccionados = seleccion.filter((id) =>
    sinFirmar.some((r) => r.id === id),
  );

  function abrirMovimiento(r: ResumenControlado) {
    const apertura = r.saldoLibro === null;
    setMovimiento(r);
    setTipoMov(apertura ? "APERTURA" : "AJUSTE");
    setCantidad(apertura ? "" : String(r.diferencia || ""));
    setDetalle("");
    setStockId(0);
    setReferencia("");
    setMensaje(undefined);
    intento.current = null;
  }

  async function accion(fn: () => Promise<string>) {
    setOcupado(true);
    setMensaje(undefined);
    try {
      setMensaje({ ok: true, texto: await fn() });
      router.refresh();
      return true;
    } catch (e) {
      setMensaje({
        ok: false,
        texto: e instanceof Error ? e.message : "Error de conexión.",
      });
      return false;
    } finally {
      setOcupado(false);
    }
  }

  const filtroHref = (cambios: Partial<typeof filtro>) => {
    const f = { ...filtro, ...cambios };
    const q = new URLSearchParams();
    q.set("sucursal", f.sucursal);
    if (f.desde) q.set("desde", f.desde);
    if (f.hasta) q.set("hasta", f.hasta);
    if (f.medicamentoId) q.set("medicamento", String(f.medicamentoId));
    if (f.soloPendientes) q.set("pendientes", "1");
    return `/privada/libro-controlados${q.size ? `?${q}` : ""}`;
  };

  return (
    <>
      {mensaje && (
        <p
          className={mensaje.ok ? styles.ok : styles.error}
          role={mensaje.ok ? "status" : "alert"}
        >
          {mensaje.texto}
        </p>
      )}
      {sucursalId !== null && (
        <>
          <div className="pos-metrics">
            <div>
              <small>Medicamentos controlados</small>
              <strong>{resumen.length}</strong>
            </div>
            <div>
              <small>Descuadres libro vs. existencias</small>
              <strong className={descuadres.length ? styles.alerta : undefined}>
                {descuadres.length}
              </strong>
            </div>
            <div>
              <small>Registros sin firmar</small>
              <strong>{pendientes}</strong>
            </div>
            <div>
              <small>Libros sin abrir</small>
              <strong>
                {resumen.filter((r) => r.saldoLibro === null).length}
              </strong>
            </div>
          </div>

          {descuadres.length > 0 && (
            <div className={styles.banner} role="alert">
              <AlertTriangle aria-hidden size={20} />
              <div>
                <b>Descuadre detectado.</b> Las existencias registradas de{" "}
                {descuadres.map((d) => d.nombre).join(", ")} no coincide con el
                saldo del libro. Revisa movimientos no registrados y regulariza
                con un ajuste firmado.
              </div>
            </div>
          )}

          <section className="pos-panel">
            <div className="pos-title">
              <div>
                <small>SALDOS</small>
                <h2>Resumen por medicamento</h2>
              </div>
            </div>
            {resumen.length ? (
              <div className={styles.tablaScroll}>
                <table className={styles.tabla}>
                  <thead>
                    <tr>
                      <th>Medicamento</th>
                      <th>Clase</th>
                      <th className={styles.num}>Saldo libro</th>
                      <th className={styles.num}>Existencias en inventario</th>
                      <th className={styles.num}>Diferencia</th>
                      <th className={styles.num}>Sin firmar</th>
                      <th>Acciones</th>
                    </tr>
                  </thead>
                  <tbody>
                    {resumen.map((r) => (
                      <tr key={r.medicamentoId}>
                        <td>
                          <Link
                            href={filtroHref({
                              medicamentoId: r.medicamentoId,
                            })}
                          >
                            {r.nombre}
                          </Link>
                        </td>
                        <td>{etiquetaControl[r.clase]}</td>
                        <td className={styles.num}>{r.saldoLibro ?? "—"}</td>
                        <td className={styles.num}>{r.stockReal}</td>
                        <td
                          className={`${styles.num} ${r.diferencia ? styles.alerta : ""}`}
                        >
                          {r.diferencia === null
                            ? "—"
                            : r.diferencia > 0
                              ? `+${r.diferencia}`
                              : r.diferencia}
                        </td>
                        <td className={styles.num}>{r.pendientesFirma}</td>
                        <td>
                          {puedeFirmar && (
                            <button
                              type="button"
                              className={styles.boton}
                              disabled={ocupado}
                              onClick={() => abrirMovimiento(r)}
                            >
                              {r.saldoLibro === null
                                ? "Abrir libro"
                                : "Registrar corrección o baja"}
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="pos-empty">
                Todavía no hay presentaciones con control legal confirmado.
              </p>
            )}
          </section>
        </>
      )}

      <section className="pos-panel">
        <div className="pos-title">
          <div>
            <small>REGISTROS</small>
            <h2>
              Movimientos
              {filtro.medicamentoId
                ? ` · ${resumen.find((r) => r.medicamentoId === filtro.medicamentoId)?.nombre ?? ""}`
                : ""}
            </h2>
          </div>
          <div className={styles.filtros}>
            <Link href={filtroHref({ soloPendientes: !filtro.soloPendientes })}>
              {filtro.soloPendientes ? "Ver todos" : "Solo sin firmar"}
            </Link>
            {filtro.medicamentoId && (
              <Link href={filtroHref({ medicamentoId: undefined })}>
                Todos los medicamentos
              </Link>
            )}
          </div>
        </div>
        {puedeFirmar && sinFirmar.length > 0 && (
          <div className={styles.acciones}>
            <button
              type="button"
              className={styles.boton}
              onClick={() =>
                setSeleccion(
                  idsSeleccionados.length === sinFirmar.length
                    ? []
                    : sinFirmar.map((r) => r.id),
                )
              }
            >
              {idsSeleccionados.length === sinFirmar.length
                ? "Quitar selección"
                : "Seleccionar pendientes"}
            </button>
            <button
              type="button"
              className={styles.botonPrimario}
              disabled={!idsSeleccionados.length || ocupado}
              onClick={() => {
                setPassword("");
                setMensaje(undefined);
                setFirmando(true);
              }}
            >
              <PenLine aria-hidden size={16} />
              Firmar {idsSeleccionados.length || ""} seleccionados
            </button>
          </div>
        )}
        {registros.length ? (
          <div className={styles.tablaScroll}>
            <table className={styles.tabla}>
              <thead>
                <tr>
                  {puedeFirmar && <th aria-label="Seleccionar" />}
                  <th>N°</th>
                  <th>Fecha</th>
                  <th>Medicamento</th>
                  <th>Tipo</th>
                  <th className={styles.num}>Cantidad</th>
                  <th className={styles.num}>Saldo</th>
                  <th>Detalle / receta</th>
                  <th>Registró</th>
                  <th>Firma Q.F.</th>
                </tr>
              </thead>
              <tbody>
                {registros.map((r) => (
                  <tr key={r.id}>
                    {puedeFirmar && (
                      <td>
                        {!r.firmadoEn && (
                          <input
                            type="checkbox"
                            aria-label={`Seleccionar registro ${r.id}`}
                            checked={seleccion.includes(r.id)}
                            onChange={(e) =>
                              setSeleccion((s) =>
                                e.target.checked
                                  ? [...s, r.id]
                                  : s.filter((x) => x !== r.id),
                              )
                            }
                          />
                        )}
                      </td>
                    )}
                    <td>{r.id}</td>
                    <td>{r.fecha}</td>
                    <td>{r.medicamento}</td>
                    <td>{etiquetasLibro[r.tipo]}</td>
                    <td className={styles.num}>
                      {tipoDelta(r.tipo, r.cantidad)}
                    </td>
                    <td className={styles.num}>{r.saldo}</td>
                    <td>
                      {r.ventaId ? (
                        <Link
                          href={`/privada/historial-y-reportes/${r.ventaId}`}
                        >
                          {r.detalle}
                        </Link>
                      ) : (
                        r.detalle
                      )}
                      {(r.referencia || r.lote) && (
                        <small className={styles.receta}>
                          {[r.lote && `Lote ${r.lote}`, r.referencia]
                            .filter(Boolean)
                            .join(" · ")}
                        </small>
                      )}
                      {puedeVerAdjuntos && (
                        <AdjuntosProtegidos
                          farmacia="privada"
                          tipo="LIBRO_CONTROLADOS"
                          entidadId={r.id}
                          puedeSubir={puedeFirmar}
                        />
                      )}
                      {r.receta && (
                        <small className={styles.receta}>
                          {r.receta.tipo === "CHEQUE"
                            ? "Cheque"
                            : r.receta.tipo === "RETENIDA"
                              ? "Retenida"
                              : "Simple"}{" "}
                          {r.receta.folio} · Paciente {r.receta.pacienteRut} ·{" "}
                          {r.receta.medicoNombre}
                        </small>
                      )}
                    </td>
                    <td>{r.registradoPor ?? "—"}</td>
                    <td>
                      {r.firmadoEn ? (
                        <span className={styles.firmado}>
                          <CheckCircle2 aria-hidden size={14} />
                          {r.firmadoPor} · {r.firmadoEn}
                        </span>
                      ) : (
                        <span className={styles.pendiente}>Pendiente</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="pos-empty">Sin movimientos registrados.</p>
        )}
        <p className="pos-footnote">
          Se muestran los últimos 200 registros. Exporta el libro completo desde
          Historial y Reportes.
        </p>
      </section>

      <Modal
        open={firmando}
        onOpenChange={(open) => !ocupado && setFirmando(open)}
        title="Firmar registros del libro"
        description={`Confirmas con tu contraseña que revisaste ${idsSeleccionados.length} registros.`}
      >
        <form
          className={styles.modalForm}
          onSubmit={async (e) => {
            e.preventDefault();
            const ok = await accion(async () => {
              const r = await enviar("/api/privada/libro-controlados/firmar", {
                ids: idsSeleccionados,
                password,
                sucursalId,
              });
              return `${r.firmados} registros firmados.`;
            });
            if (ok) {
              setSeleccion([]);
              setFirmando(false);
            }
            setPassword("");
          }}
        >
          {mensaje && !mensaje.ok && (
            <p className={styles.error} role="alert">
              {mensaje.texto}
            </p>
          )}
          <label htmlFor={`${id}-pass`}>
            Contraseña
            <input
              id={`${id}-pass`}
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </label>
          <button
            type="submit"
            className={styles.botonPrimario}
            disabled={ocupado || !password}
          >
            Firmar
          </button>
        </form>
      </Modal>

      <Modal
        open={movimiento !== null}
        onOpenChange={(open) => !ocupado && !open && setMovimiento(null)}
        title={`${tipoMov === "APERTURA" ? "Abrir libro" : "Registrar movimiento"} · ${movimiento?.nombre ?? ""}`}
        description={
          tipoMov === "APERTURA"
            ? "Ingresa el conteo físico inicial de la presentación en esta sucursal."
            : "Las correcciones concilian el libro con inventario. Las bajas confirmadas descuentan existencias."
        }
      >
        <form
          className={styles.modalForm}
          onSubmit={async (e) => {
            e.preventDefault();
            if (!movimiento || !sucursalId) return;
            const ok = await accion(async () => {
              const datos = {
                tipo: tipoMov,
                medicamentoId: movimiento.medicamentoId,
                sucursalId,
                cantidad: Number(cantidad),
                detalle,
                ...(baja && { stockId, referencia }),
              };
              const huella = JSON.stringify(datos);
              if (intento.current?.datos !== huella)
                intento.current = { datos: huella, clave: crypto.randomUUID() };
              const r = await enviar("/api/privada/libro-controlados", {
                ...datos,
                claveOperacion: intento.current.clave,
              });
              return `Movimiento registrado. Nuevo saldo del libro: ${r.saldo}.`;
            });
            if (ok) setMovimiento(null);
          }}
        >
          {mensaje && !mensaje.ok && (
            <p className={styles.error} role="alert">
              {mensaje.texto}
            </p>
          )}
          {tipoMov !== "APERTURA" && (
            <label htmlFor={`${id}-tipo`}>
              Tipo
              <select
                id={`${id}-tipo`}
                value={tipoMov}
                onChange={(e) => setTipoMov(e.target.value as typeof tipoMov)}
              >
                <option value="AJUSTE">Ajuste (regularización)</option>
                <option value="DESTRUCCION">Destrucción confirmada</option>
                <option value="ROBO">Robo confirmado</option>
                <option value="PERDIDA">Pérdida confirmada</option>
              </select>
            </label>
          )}
          {baja && (
            <>
              <label>
                Lote y ubicación
                <select
                  value={stockId || ""}
                  onChange={(e) => setStockId(Number(e.target.value))}
                  required
                >
                  <option value="">Selecciona una existencia</option>
                  {movimiento?.existencias.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.lote} · {s.ubicacion} · {s.cantidad} presentaciones
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Referencia del respaldo
                <input
                  value={referencia}
                  onChange={(e) => setReferencia(e.target.value)}
                  maxLength={120}
                  required
                />
              </label>
            </>
          )}
          <label htmlFor={`${id}-cantidad`}>
            Cantidad {tipoMov === "AJUSTE" ? "(usa − para restar)" : ""}
            <input
              id={`${id}-cantidad`}
              type="number"
              step={1}
              min={baja ? 1 : tipoMov === "APERTURA" ? 0 : undefined}
              value={cantidad}
              onChange={(e) => setCantidad(e.target.value)}
              required
            />
          </label>
          <label htmlFor={`${id}-detalle`}>
            Motivo / documento de respaldo
            <textarea
              id={`${id}-detalle`}
              rows={3}
              maxLength={300}
              value={detalle}
              onChange={(e) => setDetalle(e.target.value)}
              required
            />
          </label>
          <button
            type="submit"
            className={styles.botonPrimario}
            disabled={ocupado || !cantidad || detalle.trim().length < 5}
          >
            Registrar
          </button>
        </form>
      </Modal>
    </>
  );
}
