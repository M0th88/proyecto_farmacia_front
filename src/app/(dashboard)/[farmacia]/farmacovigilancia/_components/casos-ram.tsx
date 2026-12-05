"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { AdjuntosProtegidos } from "@/components/adjuntos-protegidos";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import type { Pharmacy } from "@/lib/auth/pharmacies";
import { enviar } from "@/lib/client-api";
import {
  type CambioRam,
  type DatosRam,
  seriedadRam,
} from "@/lib/types/farmacovigilancia";
import styles from "./casos-ram.module.css";

type Opcion = { id: number; nombre: string };
const local = (iso?: string) => {
  if (!iso) return "";
  const fecha = new Date(iso);
  return new Date(fecha.getTime() - fecha.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);
};

export function FormularioRam({
  farmacia,
  opciones,
  sucursales,
  caso,
}: {
  farmacia: Pharmacy;
  opciones: Opcion[];
  sucursales: Opcion[];
  caso?: DatosRam & { id: number; version: number };
}) {
  const router = useRouter();
  const [abierto, setAbierto] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  async function guardar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const dato = (llave: string) => String(form.get(llave) ?? "");
    const fecha = (llave: string) =>
      dato(llave) ? new Date(dato(llave)).toISOString() : undefined;
    const datos: DatosRam = {
      sucursalId: caso?.sucursalId ?? (Number(dato("sucursal")) || undefined),
      medicamentoId: Number(dato("medicamento")),
      numeroLote: dato("lote"),
      operacionId: Number(dato("operacion")) || undefined,
      detalleId: Number(dato("detalle")) || undefined,
      pacienteRef: dato("paciente"),
      observadaEn: fecha("observada") ?? "",
      conocidaEn: fecha("conocida") ?? "",
      administradaEn: fecha("administrada"),
      reaccion: dato("reaccion"),
      seriedad: dato("seriedad") as DatosRam["seriedad"],
      evolucion: dato("evolucion"),
    };
    setError("");
    setOcupado(true);
    try {
      const url = `/api/${farmacia}/farmacovigilancia`;
      const respuesta: { id: number } = caso
        ? await enviar(`${url}/${caso.id}`, "PATCH", {
            accion: "EDITAR",
            version: caso.version,
            datos,
          })
        : await enviar(url, "POST", datos);
      setAbierto(false);
      if (!caso)
        router.push(`/${farmacia}/farmacovigilancia?caso=${respuesta.id}`);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo guardar el caso.");
    } finally {
      setOcupado(false);
    }
  }

  return (
    <>
      <Button
        variant={caso ? "outline" : undefined}
        onClick={() => {
          setAbierto(true);
          setError("");
        }}
      >
        {caso ? "Editar ficha" : "Registrar sospecha"}
      </Button>
      <Modal
        open={abierto}
        onOpenChange={(open) => {
          if (!ocupado) setAbierto(open);
        }}
        title={caso ? `Editar caso #${caso.id}` : "Registrar sospecha de RAM"}
        description="Usa datos ficticios en la simulación. Puedes completar el lote después."
      >
        <form className={styles.form} onSubmit={guardar}>
          {farmacia === "privada" && !caso && (
            <label>
              Sucursal
              <select
                name="sucursal"
                required
                defaultValue={sucursales.length === 1 ? sucursales[0].id : ""}
              >
                <option value="">Seleccionar</option>
                {sucursales.map((s) => (
                  <option value={s.id} key={s.id}>
                    {s.nombre}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label>
            Medicamento
            <select
              name="medicamento"
              required
              defaultValue={caso?.medicamentoId ?? ""}
            >
              <option value="">Seleccionar</option>
              {opciones.map((m) => (
                <option value={m.id} key={m.id}>
                  {m.nombre}
                </option>
              ))}
            </select>
          </label>
          <label>
            Número de lote (opcional)
            <input
              name="lote"
              maxLength={100}
              defaultValue={caso?.numeroLote}
            />
          </label>
          <label>
            Referencia del paciente
            <input
              name="paciente"
              required
              maxLength={100}
              defaultValue={caso?.pacienteRef}
            />
          </label>
          <label>
            Número de {farmacia === "privada" ? "venta" : "dispensación"}{" "}
            (opcional)
            <input
              name="operacion"
              type="number"
              min={1}
              max={2147483647}
              defaultValue={caso?.operacionId}
            />
          </label>
          <label>
            Número de detalle (opcional)
            <input
              name="detalle"
              type="number"
              min={1}
              max={2147483647}
              defaultValue={caso?.detalleId}
            />
          </label>
          <label>
            Fecha y hora de la reacción
            <input
              name="observada"
              type="datetime-local"
              required
              defaultValue={local(caso?.observadaEn)}
            />
          </label>
          <label>
            Fecha y hora en que se conoció el caso
            <input
              name="conocida"
              type="datetime-local"
              required
              defaultValue={local(caso?.conocidaEn)}
            />
          </label>
          <label>
            Administración del medicamento (opcional al abrir)
            <input
              name="administrada"
              type="datetime-local"
              defaultValue={local(caso?.administradaEn)}
            />
          </label>
          <label>
            Seriedad
            <select
              name="seriedad"
              defaultValue={caso?.seriedad ?? "POR_EVALUAR"}
            >
              {Object.entries(seriedadRam).map(([valor, texto]) => (
                <option value={valor} key={valor}>
                  {texto}
                </option>
              ))}
            </select>
          </label>
          <label className={styles.ancho}>
            Descripción de la reacción
            <textarea
              name="reaccion"
              required
              minLength={5}
              maxLength={2000}
              defaultValue={caso?.reaccion}
            />
          </label>
          <label className={styles.ancho}>
            Evolución y medidas tomadas
            <textarea
              name="evolucion"
              maxLength={2000}
              defaultValue={caso?.evolucion}
            />
          </label>
          {error && (
            <p className={styles.ancho} role="alert">
              {error}
            </p>
          )}
          <Button type="submit" disabled={ocupado}>
            {ocupado ? "Guardando…" : "Guardar ficha"}
          </Button>
        </form>
      </Modal>
    </>
  );
}

type Accion = CambioRam extends infer T
  ? T extends { version: number }
    ? Omit<T, "version">
    : never
  : never;

export function GestionRam({
  farmacia,
  id,
  version,
  estado,
  referentes,
  referenteId,
  gestionar,
  puedeOperar,
  puedeSeguir,
  adjuntos,
}: {
  farmacia: Pharmacy;
  id: number;
  version: number;
  estado: string;
  referentes: Opcion[];
  referenteId: number | null;
  gestionar: boolean;
  puedeOperar: boolean;
  puedeSeguir: boolean;
  adjuntos: boolean;
}) {
  const router = useRouter();
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  const [adjuntoId, setAdjunto] = useState<string>();
  const url = `/api/${farmacia}/farmacovigilancia/${id}`;
  async function cambiar(accion: Accion, form?: HTMLFormElement) {
    setOcupado(true);
    setError("");
    try {
      await enviar(url, "PATCH", { ...accion, version });
      form?.reset();
      router.refresh();
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "No se pudo guardar el cambio.",
      );
    } finally {
      setOcupado(false);
    }
  }
  const abierto = estado !== "CERRADA";
  return (
    <div className={styles.gestion} aria-busy={ocupado}>
      {gestionar && abierto && (
        <form
          className={styles.acciones}
          onSubmit={(event) => {
            event.preventDefault();
            void cambiar({
              accion: "ASIGNAR",
              referenteId: Number(
                new FormData(event.currentTarget).get("referente"),
              ),
            });
          }}
        >
          <label>
            Referente
            <select name="referente" defaultValue={referenteId ?? ""} required>
              <option value="">Seleccionar</option>
              {referentes.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.nombre}
                </option>
              ))}
            </select>
          </label>
          <Button type="submit" variant="outline" disabled={ocupado}>
            Asignar referente
          </Button>
        </form>
      )}
      {puedeSeguir && abierto && (
        <form
          className={styles.acciones}
          onSubmit={(event) => {
            event.preventDefault();
            void cambiar(
              {
                accion: "SEGUIMIENTO",
                nota: String(new FormData(event.currentTarget).get("nota")),
              },
              event.currentTarget,
            );
          }}
        >
          <label>
            Seguimiento
            <textarea name="nota" required minLength={3} maxLength={2000} />
          </label>
          <Button type="submit" variant="outline" disabled={ocupado}>
            Guardar seguimiento
          </Button>
        </form>
      )}
      {puedeOperar && estado === "EN_REVISION" && (
        <Button
          variant="outline"
          disabled={ocupado}
          onClick={() => void cambiar({ accion: "LISTA" })}
        >
          Completar revisión
        </Button>
      )}
      {puedeOperar && ["LISTA", "NOTIFICADA", "CERRADA"].includes(estado) && (
        <a href={url} download>
          Descargar ficha de simulación
        </a>
      )}
      {adjuntos && (
        <AdjuntosProtegidos
          farmacia={farmacia}
          tipo="CASO_RAM"
          entidadId={id}
          puedeSubir={puedeOperar && abierto}
          onSeleccionar={
            puedeOperar && estado === "LISTA" ? setAdjunto : undefined
          }
        />
      )}
      {puedeOperar && estado === "LISTA" && (
        <form
          className={styles.acciones}
          onSubmit={(event) => {
            event.preventDefault();
            const folio = String(
              new FormData(event.currentTarget).get("folio"),
            ).trim();
            void cambiar({
              accion: "NOTIFICAR",
              folio: folio || undefined,
              adjuntoId,
            });
          }}
        >
          <label>
            Folio simulado
            <input
              name="folio"
              placeholder="SIM-…"
              maxLength={64}
              required={!adjuntoId}
            />
          </label>
          {adjuntoId && (
            <span role="status">Adjunto seleccionado como evidencia</span>
          )}
          <Button type="submit" disabled={ocupado}>
            Registrar notificación simulada
          </Button>
        </form>
      )}
      {puedeOperar && estado === "NOTIFICADA" && (
        <form
          className={styles.acciones}
          onSubmit={(event) => {
            event.preventDefault();
            void cambiar({
              accion: "CERRAR",
              nota: String(new FormData(event.currentTarget).get("cierre")),
            });
          }}
        >
          <label>
            Motivo de cierre
            <textarea name="cierre" required minLength={3} maxLength={2000} />
          </label>
          <Button type="submit" disabled={ocupado}>
            Cerrar caso
          </Button>
        </form>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
