"use client";

import { type FormEvent, useState } from "react";
import type { FichaPaciente } from "@/lib/asistencial/dispensacion";
import type { RecetaParaDispensar } from "@/lib/asistencial/recetas";
import { esFiscalizado } from "@/lib/types/controlados";
import { requiereClasificacion } from "@/lib/types/trazabilidad-asistencial";
import { formatRut } from "@/lib/user-input";
import {
  etiquetaMotivoPendiente,
  etiquetaRecetaAsistencial,
  motivosPendienteAsistencial,
  parentescos,
  problemaVigenciaAsistencial,
  solicitudDispensacionSchema,
} from "@/lib/validation/dispensacion";
import { hoyChile } from "@/lib/validation/recetas";
import styles from "./dispensacion.module.css";

type Borrador = { solicitada: string; cantidad: string };
type Props = {
  ficha: FichaPaciente;
  programa: FichaPaciente["programas"][number];
  receta: RecetaParaDispensar;
  puedeControlar: boolean;
  enfocar: number;
  onBusy: (ocupado: boolean) => void;
  onSaved: (id: number, total: number) => Promise<void>;
};

const vacio: Borrador = { solicitada: "", cantidad: "" };

export function SolicitudReceta({
  ficha,
  programa,
  receta,
  puedeControlar,
  enfocar,
  onBusy,
  onSaved,
}: Props) {
  const porMedicamento = new Map(programa.medicamentos.map((m) => [m.id, m]));
  const [borrador, setBorrador] = useState<Record<number, Borrador>>(() => {
    const linea = receta.lineas.find((l) => l.medicamentoId === enfocar);
    return linea?.pendiente
      ? { [enfocar]: { solicitada: String(linea.pendiente), cantidad: "" } }
      : {};
  });
  const [clave] = useState(() => crypto.randomUUID());
  const [controlada, setControlada] = useState(false);
  const [tercero, setTercero] = useState(false);
  const [rutRetira, setRutRetira] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  const problema = problemaVigenciaAsistencial(
    receta.emitidaEn,
    receta.vigenteHasta,
    hoyChile(),
  );
  const total = Object.values(borrador).reduce(
    (n, b) => n + Number(b.cantidad),
    0,
  );
  const haySolicitud = Object.values(borrador).some(
    (b) => Number(b.solicitada) > 0,
  );

  async function confirmar(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (ocupado || problema || !programa.vigente) return;
    const form = new FormData(event.currentTarget);
    const parsed = solicitudDispensacionSchema.safeParse({
      claveOperacion: clave,
      pacienteRut: ficha.rut,
      recetaId: receta.id,
      controlada: controlada || undefined,
      observaciones: form.get("observaciones"),
      retira:
        tercero && total > 0
          ? {
              rut: rutRetira,
              nombre: form.get("nombreRetira"),
              parentesco: form.get("parentesco"),
            }
          : undefined,
      items: receta.lineas.flatMap((l) => {
        const draft = borrador[l.medicamentoId] ?? vacio;
        if (!Number(draft.solicitada)) return [];
        return [
          {
            medicamentoId: l.medicamentoId,
            solicitada: Number(draft.solicitada),
            cantidad: Number(draft.cantidad),
            motivo: form.get(`motivo-${l.medicamentoId}`) || undefined,
            proximoPaso: form.get(`paso-${l.medicamentoId}`) ?? "",
          },
        ];
      }),
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0].message);
      return;
    }
    setError("");
    setOcupado(true);
    onBusy(true);
    try {
      const response = await fetch("/api/asistencial/dispensaciones", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
      });
      const data = await response.json();
      if (!response.ok && response.status < 500) {
        setError(data.error ?? "No se pudo registrar la solicitud.");
        return;
      }
      if (!response.ok || !Number.isSafeInteger(data.id)) throw new Error();
      await onSaved(data.id, total);
    } catch {
      setError(
        "No se pudo confirmar el resultado. Reintenta con los mismos datos o consulta el historial.",
      );
    } finally {
      setOcupado(false);
      onBusy(false);
    }
  }

  return (
    <form className="pos-panel" onSubmit={confirmar}>
      <h2>
        {receta.folio} · {etiquetaRecetaAsistencial[receta.tipo]}
      </h2>
      <p>
        Prescriptor {receta.medicoNombre} ({receta.medicoRut}) · Emisión{" "}
        {receta.emitidaEn} · Vigente hasta {receta.vigenteHasta}
      </p>
      {problema && <p className={styles.aviso}>{problema}</p>}
      {!programa.vigente && (
        <p className={styles.aviso}>
          La inscripción en el programa no está vigente.
        </p>
      )}
      <fieldset
        className={styles.grupo}
        disabled={ocupado || !!problema || !programa.vigente}
      >
        <legend>Medicamentos de la receta</legend>
        {puedeControlar &&
          receta.lineas.some((l) => esFiscalizado(l.controlLegal)) && (
            <div className={styles.opciones}>
              <label>
                <input
                  type="checkbox"
                  checked={controlada}
                  onChange={(e) => {
                    setControlada(e.target.checked);
                    if (!e.target.checked)
                      setBorrador((b) => {
                        const siguientes = { ...b };
                        for (const l of receta.lineas)
                          if (
                            b[l.medicamentoId] &&
                            esFiscalizado(l.controlLegal)
                          )
                            siguientes[l.medicamentoId] = {
                              ...b[l.medicamentoId],
                              cantidad: "0",
                            };
                        return siguientes;
                      });
                  }}
                />
                Registrar por el flujo autorizado de controlados
              </label>
            </div>
          )}
        <div className={styles.desplazable}>
          <table className={styles.tabla}>
            <thead>
              <tr>
                <th>Medicamento e indicación</th>
                <th>Prescrito</th>
                <th>Stock apto</th>
                <th>Cuota disponible este mes</th>
                <th>Entregado</th>
                <th>Saldo receta</th>
                <th>Pendiente registrado</th>
                <th>Solicitado hoy</th>
                <th>Entregar hoy</th>
              </tr>
            </thead>
            <tbody>
              {receta.lineas.map((l) => {
                const cantidad = borrador[l.medicamentoId] ?? vacio;
                const m = porMedicamento.get(l.medicamentoId);
                const disponible = m?.stock ?? 0;
                const cuota = Math.max(
                  0,
                  (m?.cuotaMensual ?? 0) - (m?.usadoMes ?? 0),
                );
                const sinClasificar = requiereClasificacion(
                  l.condicionVenta,
                  l.controlLegal,
                );
                const fiscalizado = esFiscalizado(l.controlLegal);
                const maximo =
                  sinClasificar || (fiscalizado && (!controlada || !l.revisada))
                    ? 0
                    : Math.min(l.saldo, disponible, cuota);
                function cambiarSolicitada(value: string) {
                  const unidades = Number(value);
                  const entrega = Math.min(unidades, maximo);
                  setBorrador((b) => ({
                    ...b,
                    [l.medicamentoId]: {
                      solicitada: value,
                      cantidad: unidades ? String(entrega) : "",
                    },
                  }));
                }
                return (
                  <tr key={l.medicamentoId}>
                    <td>
                      <b>{m?.nombre ?? l.medicamento}</b>
                      <br />
                      <small>{l.indicacion}</small>
                      {sinClasificar && <p>Pendiente de clasificación</p>}
                      {fiscalizado && (
                        <p>
                          {l.revisada
                            ? "Revisión institucional registrada"
                            : "Requiere revisión institucional"}
                        </p>
                      )}
                      {!!m?.lotes.length && (
                        <details>
                          <summary>Lotes aptos por vencimiento</summary>
                          <ul>
                            {m.lotes.map((lote) => (
                              <li key={lote.id}>
                                {lote.numero} · vence {lote.vence}
                              </li>
                            ))}
                          </ul>
                        </details>
                      )}
                    </td>
                    <td className={styles.num}>{l.prescrita}</td>
                    <td className={styles.num}>{disponible}</td>
                    <td className={styles.num}>{cuota}</td>
                    <td className={styles.num}>{l.entregada}</td>
                    <td className={styles.num}>{l.saldo}</td>
                    <td className={styles.num}>{l.pendiente}</td>
                    <td>
                      <input
                        className={styles.unidades}
                        type="number"
                        min={0}
                        max={l.saldo}
                        placeholder="0"
                        aria-label={`Solicitado de ${l.medicamento}`}
                        value={cantidad.solicitada}
                        disabled={!l.saldo || !m}
                        onChange={(e) => cambiarSolicitada(e.target.value)}
                      />
                    </td>
                    <td>
                      <input
                        className={styles.unidades}
                        type="number"
                        min={0}
                        max={Math.min(maximo, Number(cantidad.solicitada))}
                        placeholder="0"
                        aria-label={`Entregar de ${l.medicamento}`}
                        value={cantidad.cantidad}
                        disabled={!maximo || !Number(cantidad.solicitada)}
                        onChange={(e) => {
                          const valor = e.target.value;
                          setBorrador((b) => ({
                            ...b,
                            [l.medicamentoId]: { ...cantidad, cantidad: valor },
                          }));
                        }}
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {receta.lineas.map((l) => {
          const actual = borrador[l.medicamentoId] ?? vacio;
          const pendiente = Number(actual.solicitada) - Number(actual.cantidad);
          if (pendiente <= 0) return null;
          return (
            <fieldset className={styles.grupo} key={l.medicamentoId}>
              <legend>
                {l.medicamento} · {pendiente} unidades por resolver
              </legend>
              <label>
                Motivo del pendiente
                <select
                  name={`motivo-${l.medicamentoId}`}
                  required
                  defaultValue={l.motivo ?? ""}
                >
                  <option value="">Selecciona un motivo</option>
                  {motivosPendienteAsistencial.map((motivo) => (
                    <option key={motivo} value={motivo}>
                      {etiquetaMotivoPendiente[motivo]}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Próximo paso
                <input
                  name={`paso-${l.medicamentoId}`}
                  required
                  maxLength={300}
                  defaultValue={l.proximoPaso ?? ""}
                />
              </label>
            </fieldset>
          );
        })}
        {total > 0 && (
          <fieldset className={styles.grupo}>
            <legend>¿Quién retira?</legend>
            <div className={styles.opciones}>
              <label>
                <input
                  type="radio"
                  name="retiro"
                  checked={!tercero}
                  onChange={() => setTercero(false)}
                />
                Titular
              </label>
              <label>
                <input
                  type="radio"
                  name="retiro"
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
                    required
                    value={rutRetira}
                    onChange={(e) => setRutRetira(formatRut(e.target.value))}
                  />
                </label>
                <label>
                  Nombre de quien retira
                  <input name="nombreRetira" required maxLength={120} />
                </label>
                <label>
                  Parentesco
                  <select name="parentesco" required>
                    <option value="">Selecciona…</option>
                    {parentescos.map((p) => (
                      <option key={p}>{p}</option>
                    ))}
                  </select>
                </label>
              </>
            )}
          </fieldset>
        )}
        <label>
          Observaciones
          <textarea name="observaciones" rows={2} maxLength={300} />
        </label>
      </fieldset>
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      <button
        type="submit"
        className="pos-charge"
        disabled={ocupado || !!problema || !programa.vigente || !haySolicitud}
      >
        {total > 0
          ? `Registrar entrega · ${total} unidades`
          : "Registrar solicitud sin entrega"}
      </button>
    </form>
  );
}
