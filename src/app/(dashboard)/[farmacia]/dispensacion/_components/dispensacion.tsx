"use client";

import { CheckCircle2, Search, UserRound } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useRef, useState } from "react";
import { LoadingPanel } from "@/components/section-loading";
import type { FichaPaciente } from "@/lib/asistencial/dispensacion";
import { formatRut } from "@/lib/user-input";
import {
  dispensacionSchema,
  etiquetaTipoPrograma,
  parentescos,
  problemaRecetaAsistencial,
  textoPrevision,
  VIGENCIA_RECETA_DIAS,
} from "@/lib/validation/dispensacion";
import { hoyChile } from "@/lib/validation/recetas";
import styles from "./dispensacion.module.css";

type Receta = {
  folio: string;
  medicoRut: string;
  medicoNombre: string;
  fecha: string;
};
type Retira = { rut: string; nombre: string; parentesco: string };
type LineaReceta = { prescrita: string; indicacion: string };
const lineaVacia: LineaReceta = { prescrita: "", indicacion: "" };

export function Dispensacion({
  fichaInicial = null,
  pendienteInicial,
}: {
  fichaInicial?: FichaPaciente | null;
  pendienteInicial?: number;
}) {
  const id = useId();
  const router = useRouter();
  const [rut, setRut] = useState(fichaInicial?.rut ?? "");
  const [ficha, setFicha] = useState<FichaPaciente | null>(fichaInicial);
  const [pendienteId, setPendienteId] = useState(pendienteInicial);
  const pendiente = ficha?.pendientes.find((p) => p.id === pendienteId);
  const [programaId, setProgramaId] = useState(
    pendiente?.programaId ??
      fichaInicial?.programas.find((p) => p.vigente)?.id ??
      0,
  );
  const [cantidades, setCantidades] = useState<Record<number, string>>(() => {
    const programa = fichaInicial?.programas.find(
      (p) => p.id === pendiente?.programaId && p.vigente,
    );
    return Object.fromEntries(
      programa?.medicamentos.map((m) => {
        const saldo =
          pendiente?.items.find((item) => item.medicamentoId === m.id)
            ?.cantidad ?? 0;
        const cantidad = Math.max(
          0,
          Math.min(saldo, m.stock, m.cuotaMensual - m.usadoMes),
        );
        return [m.id, cantidad ? String(cantidad) : ""];
      }) ?? [],
    );
  });
  const [receta, setReceta] = useState<Receta>(
    pendiente?.receta ?? {
      folio: "",
      medicoRut: "",
      medicoNombre: "",
      fecha: hoyChile(),
    },
  );
  const [tercero, setTercero] = useState(false);
  const [retira, setRetira] = useState<Retira>({
    rut: "",
    nombre: "",
    parentesco: "",
  });
  const [observaciones, setObservaciones] = useState("");
  const [error, setError] = useState(
    pendienteInicial && !pendiente ? "El pendiente ya no está disponible." : "",
  );
  const [exito, setExito] = useState("");
  const [comprobanteId, setComprobanteId] = useState<number | null>(null);
  const [lineasReceta, setLineasReceta] = useState<Record<number, LineaReceta>>(
    {},
  );
  const [operacion, setOperacion] = useState<"buscar" | "confirmar" | null>(
    null,
  );
  const ocupado = operacion !== null;
  const buscando = operacion === "buscar";
  const [clave, setClave] = useState(() => crypto.randomUUID());
  const ultimoEnvio = useRef<string | null>(null);

  async function buscar(rutBuscado = rut) {
    setOperacion("buscar");
    setError("");
    try {
      const r = await fetch(
        `/api/asistencial/pacientes?rut=${encodeURIComponent(rutBuscado)}`,
        { cache: "no-store" },
      );
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(data.error ?? "No se pudo buscar.");
      const f = data as FichaPaciente;
      setFicha(f);
      setProgramaId(
        (current) =>
          f.programas.find((p) => p.id === current && p.vigente)?.id ??
          f.programas.find((p) => p.vigente)?.id ??
          0,
      );
      setCantidades({});
      setLineasReceta({});
      setPendienteId(undefined);
      setClave(crypto.randomUUID());
      ultimoEnvio.current = null;
    } catch (e) {
      setFicha(null);
      setError(e instanceof Error ? e.message : "Error de conexión.");
    } finally {
      setOperacion(null);
    }
  }

  const programa = ficha?.programas.find(
    (p) => p.id === programaId && p.vigente,
  );
  const medicamentos = (programa?.medicamentos ?? []).filter(
    (m) =>
      !pendiente || pendiente.items.some((item) => item.medicamentoId === m.id),
  );
  const items = medicamentos
    .map((m) => {
      const cantidad = Number(cantidades[m.id] || 0);
      return {
        medicamentoId: m.id,
        cantidad,
        entregar: !pendiente && cantidad > m.stock ? m.stock : undefined,
      };
    })
    .filter((i) => i.cantidad > 0);
  const aEntregar = items.reduce((n, i) => n + (i.entregar ?? i.cantidad), 0);
  const aPendiente = items.reduce((n, i) => n + i.cantidad, 0) - aEntregar;

  async function confirmar() {
    if (ocupado || !ficha || !programa) return;
    setError("");
    setExito("");
    setComprobanteId(null);
    if (
      !pendiente &&
      items.some(({ medicamentoId }) => !lineasReceta[medicamentoId]?.prescrita)
    )
      return setError(
        "Completa la cantidad prescrita de cada medicamento solicitado.",
      );
    const parsed = dispensacionSchema.safeParse({
      claveOperacion: clave,
      pendienteId: pendiente?.id,
      pacienteRut: ficha.rut,
      programaId: programa.id,
      receta,
      retira: tercero ? retira : undefined,
      observaciones,
      items: pendiente
        ? items
        : items.map((item) => ({
            ...item,
            prescrita: Number(lineasReceta[item.medicamentoId].prescrita),
            indicacion: lineasReceta[item.medicamentoId].indicacion,
          })),
    });
    if (!parsed.success)
      return setError(parsed.error.issues[0]?.message ?? "Revisa los datos.");
    const body = JSON.stringify(parsed.data);
    if (body !== ultimoEnvio.current) {
      const problema = problemaRecetaAsistencial(receta.fecha, hoyChile());
      if (problema) return setError(problema);
      for (const m of programa.medicamentos) {
        const c = Number(cantidades[m.id] || 0);
        if (!c) continue;
        if (c > m.cuotaMensual - m.usadoMes)
          return setError(`${m.nombre}: supera la cuota restante del mes.`);
        if (
          pendiente &&
          c >
            Math.min(
              m.stock,
              pendiente.items.find((i) => i.medicamentoId === m.id)?.cantidad ??
                0,
            )
        )
          return setError(
            `${m.nombre}: supera el saldo pendiente o el stock disponible.`,
          );
      }
    }
    ultimoEnvio.current = body;
    setOperacion("confirmar");
    try {
      const r = await fetch("/api/asistencial/dispensaciones", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body,
      });
      const data = await r.json().catch(() => ({}));
      if (r.status < 500 && !r.ok) {
        setError(data.error ?? "No se pudo registrar.");
        return;
      }
      if (!r.ok || !Number.isSafeInteger(data.id))
        throw new Error("No se pudo confirmar el resultado.");
      setExito(
        data.pendientes > 0
          ? `Solicitud #${data.id}: ${data.entregadas} unidades entregadas y ${data.pendientes} pendientes por falta de stock.`
          : `Entrega #${data.id}: ${data.entregadas} unidades registradas${pendiente ? ` para el pendiente #${pendiente.id}` : ""}.`,
      );
      setComprobanteId(data.id);
      setTercero(false);
      setRetira({ rut: "", nombre: "", parentesco: "" });
      setObservaciones("");
      setReceta({
        folio: "",
        medicoRut: "",
        medicoNombre: "",
        fecha: hoyChile(),
      });
      router.push(`/asistencial/dispensacion/comprobante/${data.id}`);
    } catch {
      setError(
        "No se pudo confirmar el resultado. Reintenta con los mismos datos o consulta el historial del paciente.",
      );
    } finally {
      setOperacion(null);
    }
  }

  return (
    <section className="pos-shell">
      <header className="pos-header">
        <div>
          <h1>Dispensación</h1>
          <span>
            Entrega sin costo a pacientes inscritos en programas de salud, con
            control de cuota mensual, receta y salida FEFO.
          </span>
          <nav className="pos-accesos" aria-label="Accesos de dispensación">
            <Link href="/asistencial/dispensacion?vista=pendientes">
              Pendientes de entrega
            </Link>
            <Link href="/asistencial/pacientes">Pacientes</Link>
            <Link href="/asistencial/programas">Programas</Link>
            <Link href="/asistencial/remesas">Remesas CENABAST</Link>
          </nav>
        </div>
      </header>

      <section className="pos-panel">
        <form
          className={styles.buscar}
          onSubmit={(e) => {
            e.preventDefault();
            if (rut && !ocupado) {
              setExito("");
              setComprobanteId(null);
              void buscar();
            }
          }}
        >
          <label htmlFor={`${id}-rut`}>
            RUT del paciente
            <input
              id={`${id}-rut`}
              value={rut}
              placeholder="12.345.678-9"
              autoFocus
              onChange={(e) => setRut(formatRut(e.target.value))}
            />
          </label>
          <button type="submit" disabled={!rut || ocupado}>
            <Search aria-hidden size={16} /> {buscando ? "Buscando…" : "Buscar"}
          </button>
        </form>
        {exito && (
          <p className={styles.exito} role="status">
            <CheckCircle2 aria-hidden size={18} /> {exito}
          </p>
        )}
        {comprobanteId && (
          <p>
            <Link
              className={styles.enlaceComprobante}
              prefetch={false}
              href={`/asistencial/dispensacion/comprobante/${comprobanteId}`}
            >
              Ver comprobante #{comprobanteId}
            </Link>
          </p>
        )}
        {error && (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}
      </section>

      {buscando && (
        <div
          className={styles.columnas}
          role="status"
          aria-label="Cargando ficha del paciente"
        >
          <LoadingPanel title="Ficha del paciente" />
          <LoadingPanel />
        </div>
      )}

      {ficha && !buscando && ficha.pendientes.length > 0 && (
        <section className="pos-panel">
          <h2>Pendientes del paciente</h2>
          <ul>
            {ficha.pendientes.map((p) => (
              <li key={p.id}>
                #{p.id} · {p.programa}:{" "}
                {p.items.map((i) => `${i.cantidad} × ${i.nombre}`).join(", ")}{" "}
                {p.id === pendienteId ? (
                  <strong>En atención</strong>
                ) : problemaRecetaAsistencial(p.receta.fecha, hoyChile()) ? (
                  <span>Receta requiere revisión</span>
                ) : (
                  <Link href={`/asistencial/dispensacion?pendiente=${p.id}`}>
                    Retomar #{p.id}
                  </Link>
                )}
              </li>
            ))}
          </ul>
          {pendiente && (
            <p className={styles.aviso}>
              Estás atendiendo el pendiente #{pendiente.id}. Solo se descontará
              lo que entregues ahora.{" "}
              <Link href="/asistencial/dispensacion?vista=pendientes">
                Volver a la bandeja
              </Link>
            </p>
          )}
        </section>
      )}

      {ficha && !buscando && (
        <div className={styles.columnas}>
          <section className="pos-panel">
            <div className={styles.paciente}>
              <UserRound aria-hidden size={28} />
              <div>
                <h2>{ficha.nombre}</h2>
                <small>
                  {ficha.rut} ·{" "}
                  <span
                    className={styles.prevision}
                    data-alerta={ficha.prevision !== "FONASA" || undefined}
                  >
                    {textoPrevision(ficha.prevision, ficha.tramoFonasa)}
                  </span>
                </small>
              </div>
            </div>
            {ficha.prevision !== "FONASA" && (
              <p className={styles.aviso} role="note">
                {ficha.prevision
                  ? "El paciente no es beneficiario Fonasa: confirma su derecho a retiro sin costo en la red pública (por ejemplo, programa GES)."
                  : "Previsión sin registrar: actualízala en Pacientes antes de entregar."}
              </p>
            )}
            {ficha.programas.length ? (
              <div
                className={styles.programas}
                role="radiogroup"
                aria-label="Programa"
              >
                {ficha.programas.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    role="radio"
                    aria-checked={p.id === programaId}
                    disabled={ocupado || !p.vigente || !!pendiente}
                    onClick={() => {
                      setProgramaId(p.id);
                      setCantidades({});
                      setLineasReceta({});
                    }}
                  >
                    <b>{p.nombre}</b>
                    <small>
                      {etiquetaTipoPrograma[p.tipo]}
                      {!p.vigente && " · Inscripción no vigente"}
                    </small>
                  </button>
                ))}
              </div>
            ) : (
              <p className="pos-empty">
                El paciente no está inscrito en programas.{" "}
                <Link href="/asistencial/pacientes">Inscríbelo aquí</Link>.
              </p>
            )}

            {programa && (
              <table className={styles.tabla}>
                <thead>
                  <tr>
                    <th>Medicamento</th>
                    <th className={styles.num}>Cuota mes</th>
                    <th className={styles.num}>Entregado</th>
                    <th className={styles.num}>Stock</th>
                    {pendiente && <th className={styles.num}>Pendiente</th>}
                    <th className={styles.num}>
                      {pendiente ? "Entregar" : "Solicitado"}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {medicamentos.map((m) => {
                    const restante = Math.max(0, m.cuotaMensual - m.usadoMes);
                    const saldo =
                      pendiente?.items.find((i) => i.medicamentoId === m.id)
                        ?.cantidad ?? 0;
                    const maximo = pendiente
                      ? Math.min(restante, m.stock, saldo)
                      : restante;
                    return (
                      <tr key={m.id}>
                        <td>{m.nombre}</td>
                        <td className={styles.num}>{m.cuotaMensual}</td>
                        <td className={styles.num}>{m.usadoMes}</td>
                        <td
                          className={`${styles.num} ${m.stock < restante ? styles.alerta : ""}`}
                        >
                          {m.stock}
                        </td>
                        {pendiente && <td className={styles.num}>{saldo}</td>}
                        <td className={styles.num}>
                          <span className={styles.cantidad}>
                            <input
                              type="number"
                              min={0}
                              max={maximo}
                              step={1}
                              aria-label={`Cantidad de ${m.nombre}`}
                              value={cantidades[m.id] ?? ""}
                              placeholder="0"
                              disabled={ocupado || !maximo}
                              onChange={(e) =>
                                setCantidades({
                                  ...cantidades,
                                  [m.id]: e.target.value,
                                })
                              }
                            />
                            <button
                              type="button"
                              disabled={ocupado || !maximo}
                              onClick={() =>
                                setCantidades({
                                  ...cantidades,
                                  [m.id]: String(maximo),
                                })
                              }
                            >
                              {pendiente ? "Máx." : "Cuota"}
                            </button>
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </section>

          <aside className="pos-panel">
            <fieldset
              className={styles.grupo}
              disabled={ocupado || !!pendiente}
            >
              <legend>Receta</legend>
              <label>
                RUT médico
                <input
                  value={receta.medicoRut}
                  placeholder="12.345.678-9"
                  onChange={(e) =>
                    setReceta({
                      ...receta,
                      medicoRut: formatRut(e.target.value),
                    })
                  }
                />
              </label>
              <label>
                Nombre médico
                <input
                  value={receta.medicoNombre}
                  maxLength={120}
                  onChange={(e) =>
                    setReceta({ ...receta, medicoNombre: e.target.value })
                  }
                />
              </label>
              <label>
                Fecha de la receta
                <input
                  type="date"
                  value={receta.fecha}
                  max={hoyChile()}
                  onChange={(e) =>
                    setReceta({ ...receta, fecha: e.target.value })
                  }
                />
              </label>
              <label>
                Folio (opcional)
                <input
                  value={receta.folio}
                  maxLength={40}
                  onChange={(e) =>
                    setReceta({ ...receta, folio: e.target.value })
                  }
                />
              </label>
              <small>
                Límite del simulador: {VIGENCIA_RECETA_DIAS} días desde su
                emisión.
              </small>
            </fieldset>

            {items.length > 0 && (
              <fieldset className={styles.grupo} disabled={ocupado}>
                <legend>Receta por medicamento</legend>
                {items.map((item) => {
                  const linea = lineasReceta[item.medicamentoId] ?? lineaVacia;
                  const original = pendiente?.items.find(
                    (i) => i.medicamentoId === item.medicamentoId,
                  );
                  return (
                    <div
                      className={styles.lineaReceta}
                      key={item.medicamentoId}
                      role="group"
                      aria-labelledby={`${id}-receta-linea-${item.medicamentoId}`}
                    >
                      <strong id={`${id}-receta-linea-${item.medicamentoId}`}>
                        {
                          medicamentos.find((m) => m.id === item.medicamentoId)
                            ?.nombre
                        }
                      </strong>
                      {pendiente ? (
                        <p>
                          Prescritas: {original?.prescrita ?? "Sin registro"}
                          {original?.indicacion && (
                            <span> · {original.indicacion}</span>
                          )}
                        </p>
                      ) : (
                        <>
                          <label>
                            Cantidad prescrita
                            <input
                              type="number"
                              min={item.cantidad}
                              max={100000}
                              step={1}
                              value={linea.prescrita}
                              onChange={(event) =>
                                setLineasReceta({
                                  ...lineasReceta,
                                  [item.medicamentoId]: {
                                    ...linea,
                                    prescrita: event.target.value,
                                  },
                                })
                              }
                            />
                          </label>
                          <label>
                            Indicaciones de la receta (opcional)
                            <textarea
                              rows={2}
                              maxLength={240}
                              placeholder="Dosis, vía, frecuencia y duración según la receta"
                              value={linea.indicacion}
                              onChange={(event) =>
                                setLineasReceta({
                                  ...lineasReceta,
                                  [item.medicamentoId]: {
                                    ...linea,
                                    indicacion: event.target.value,
                                  },
                                })
                              }
                            />
                          </label>
                        </>
                      )}
                      <small>
                        {item.cantidad} solicitadas ·{" "}
                        {item.entregar ?? item.cantidad} a entregar
                      </small>
                    </div>
                  );
                })}
              </fieldset>
            )}

            <fieldset className={styles.grupo} disabled={ocupado}>
              <legend>¿Quién retira?</legend>
              <div className={styles.opciones}>
                <label>
                  <input
                    type="radio"
                    name={`${id}-retira`}
                    checked={!tercero}
                    onChange={() => setTercero(false)}
                  />
                  El titular
                </label>
                <label>
                  <input
                    type="radio"
                    name={`${id}-retira`}
                    checked={tercero}
                    onChange={() => setTercero(true)}
                  />
                  Otra persona
                </label>
              </div>
              {tercero && (
                <>
                  <label>
                    RUT de quien retira
                    <input
                      value={retira.rut}
                      placeholder="12.345.678-9"
                      onChange={(e) =>
                        setRetira({ ...retira, rut: formatRut(e.target.value) })
                      }
                    />
                  </label>
                  <label>
                    Nombre
                    <input
                      value={retira.nombre}
                      maxLength={120}
                      onChange={(e) =>
                        setRetira({ ...retira, nombre: e.target.value })
                      }
                    />
                  </label>
                  <label>
                    Parentesco
                    <select
                      value={retira.parentesco}
                      onChange={(e) =>
                        setRetira({ ...retira, parentesco: e.target.value })
                      }
                    >
                      <option value="">Selecciona…</option>
                      {parentescos.map((p) => (
                        <option key={p}>{p}</option>
                      ))}
                    </select>
                  </label>
                </>
              )}
              <label>
                Observaciones
                <textarea
                  rows={2}
                  maxLength={300}
                  value={observaciones}
                  onChange={(e) => setObservaciones(e.target.value)}
                />
              </label>
            </fieldset>

            {aPendiente > 0 && (
              <div className={styles.aviso}>
                <strong>
                  {aEntregar} para entregar · {aPendiente} pendientes por falta
                  de stock
                </strong>
                <ul>
                  {items
                    .filter((i) => i.entregar !== undefined)
                    .map((i) => (
                      <li key={i.medicamentoId}>
                        {
                          medicamentos.find((m) => m.id === i.medicamentoId)
                            ?.nombre
                        }
                        : {i.cantidad - (i.entregar ?? 0)} pendientes
                      </li>
                    ))}
                </ul>
              </div>
            )}
            <button
              type="button"
              className="pos-charge"
              disabled={
                ocupado ||
                !programa ||
                !items.length ||
                (!!pendiente &&
                  !!problemaRecetaAsistencial(receta.fecha, hoyChile()))
              }
              onClick={confirmar}
            >
              {aPendiente
                ? aEntregar
                  ? "Registrar entrega parcial"
                  : "Registrar sin entrega"
                : `Registrar entrega · ${aEntregar} unidades`}
            </button>
            <p className="pos-footnote">
              Sin costo para el paciente. Se descuentan primero los lotes más
              próximos a vencer.
            </p>
          </aside>
        </div>
      )}

      {ficha && !buscando && ficha.historial.length > 0 && (
        <section className="pos-panel">
          <div className="pos-title">
            <h2>Últimas dispensaciones</h2>
          </div>
          <table className={styles.tabla}>
            <thead>
              <tr>
                <th>N°</th>
                <th>Fecha</th>
                <th>Programa</th>
                <th>Retiró</th>
                <th>Medicamentos</th>
                <th>Documento</th>
              </tr>
            </thead>
            <tbody>
              {ficha.historial.map((h) => (
                <tr key={h.id}>
                  <td>{h.id}</td>
                  <td>{h.fecha}</td>
                  <td>{h.programa}</td>
                  <td>{h.retira}</td>
                  <td>
                    {h.sinEntrega
                      ? "Sin entrega por falta de stock"
                      : h.detalle}
                    {h.quedaronPendientes > 0 && (
                      <small>
                        {" "}
                        · {h.quedaronPendientes} quedaron pendientes
                      </small>
                    )}
                    {h.pendienteId && (
                      <small> · Pendiente #{h.pendienteId}</small>
                    )}
                  </td>
                  <td>
                    <Link
                      className={styles.enlaceComprobante}
                      prefetch={false}
                      href={`/asistencial/dispensacion/comprobante/${h.id}`}
                      aria-label={`Ver comprobante #${h.id}`}
                    >
                      {h.sinEntrega ? "Ver constancia" : "Ver comprobante"}
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </section>
  );
}
