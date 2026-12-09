"use client";

import { Pencil, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { AyudaModulo } from "@/components/ayuda-modulo";
import g from "@/components/gestion.module.css";
import { Modal } from "@/components/ui/modal";
import { enviar } from "@/lib/client-api";
import { formatRut } from "@/lib/user-input";
import {
  proveedorNuevoSchema,
  proveedorSchema,
} from "@/lib/validation/abastecimiento";
import { normalizePhone } from "@/lib/validation/user-fields";

type Proveedor = {
  id: number;
  rut: string;
  razonSocial: string;
  nombreFantasia: string;
  contacto: string;
  celular: string;
  telefono: string;
  email: string;
  direccion: string;
  activo: boolean;
  ordenes: number;
  rechazosPendientes: number;
};
type Borrador = Omit<Proveedor, "id" | "ordenes" | "rechazosPendientes"> & {
  id?: number;
};
const vacio: Borrador = {
  rut: "",
  razonSocial: "",
  nombreFantasia: "",
  contacto: "",
  celular: "",
  telefono: "",
  email: "",
  direccion: "",
  activo: true,
};
const CAMPOS: {
  k: keyof Borrador;
  label: string;
  max: number;
  type?: "email" | "tel";
  placeholder?: string;
  prefijo?: "+569" | "+56";
}[] = [
  { k: "razonSocial", label: "Nombre o Razón Social", max: 120 },
  { k: "nombreFantasia", label: "Nombre de fantasía", max: 120 },
  { k: "contacto", label: "Nombre de la persona de contacto", max: 120 },
  {
    k: "celular",
    label: "Celular",
    max: 30,
    type: "tel",
    placeholder: "8765 4321",
    prefijo: "+569",
  },
  {
    k: "telefono",
    label: "Teléfono fijo (opcional)",
    max: 30,
    type: "tel",
    placeholder: "45 223 4567",
    prefijo: "+56",
  },
  { k: "email", label: "Correo", max: 120, type: "email" },
  { k: "direccion", label: "Dirección", max: 160 },
];

function numeroSinPrefijo(value: string, prefijo: "+569" | "+56") {
  if (value.startsWith(prefijo)) return value.slice(prefijo.length);
  const numero = normalizePhone(value);
  if (numero.startsWith(prefijo)) return numero.slice(prefijo.length);
  const prefijoSinMas = prefijo.slice(1);
  if (/^56\d{9}$/.test(numero) && numero.startsWith(prefijoSinMas))
    return numero.slice(prefijoSinMas.length);
  if (prefijo === "+569" && /^9\d{8}$/.test(numero)) return numero.slice(1);
  return value;
}

export function Proveedores({ proveedores }: { proveedores: Proveedor[] }) {
  const router = useRouter();
  const id = useId();
  const [form, setForm] = useState<Borrador | null>(null);
  const [busqueda, setBusqueda] = useState("");
  const [error, setError] = useState("");
  const [aviso, setAviso] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const filtrados = proveedores.filter((p) =>
    `${p.rut} ${p.razonSocial} ${p.nombreFantasia} ${p.contacto}`
      .toLowerCase()
      .includes(busqueda.toLowerCase()),
  );

  async function guardar() {
    if (!form) return;
    const schema = form.id ? proveedorSchema : proveedorNuevoSchema;
    const parsed = schema.safeParse(form);
    if (!parsed.success)
      return setError(parsed.error.issues[0]?.message ?? "Revisa los datos.");
    setOcupado(true);
    setError("");
    try {
      await enviar(
        "/api/privada/proveedores",
        form.id ? "PATCH" : "POST",
        form.id ? { ...parsed.data, id: form.id } : parsed.data,
      );
      setAviso(`Proveedor «${parsed.data.razonSocial}» guardado.`);
      setForm(null);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error de conexión.");
    } finally {
      setOcupado(false);
    }
  }

  return (
    <section className="pos-shell">
      <header className="pos-header">
        <div>
          <h1>
            Proveedores
            <AyudaModulo modulo="proveedores" />
          </h1>
          <span>
            Directorio de droguerías y laboratorios que abastecen la farmacia.
            Se usan en compras, rechazos y devoluciones.
          </span>
        </div>
      </header>
      <div className="pos-metrics">
        <div>
          <small>Proveedores activos</small>
          <strong>{proveedores.filter((p) => p.activo).length}</strong>
        </div>
        <div>
          <small>Órdenes de compra</small>
          <strong>{proveedores.reduce((n, p) => n + p.ordenes, 0)}</strong>
        </div>
        <div>
          <small>Rechazos por devolver</small>
          <strong>
            {proveedores.reduce((n, p) => n + p.rechazosPendientes, 0)}
          </strong>
        </div>
        <div>
          <small>Inactivos</small>
          <strong>{proveedores.filter((p) => !p.activo).length}</strong>
        </div>
      </div>
      {aviso && (
        <p className={g.ok} role="status">
          {aviso}
        </p>
      )}
      <section className="pos-panel">
        <div className={g.barra}>
          <input
            className={g.buscar}
            type="search"
            placeholder="Buscar por RUT, nombre o contacto"
            aria-label="Buscar proveedores"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
          />
          <button
            type="button"
            className={g.primario}
            onClick={() => {
              setError("");
              setForm(vacio);
            }}
          >
            <Plus aria-hidden size={16} /> Nuevo proveedor
          </button>
        </div>
        {filtrados.length ? (
          <div className={g.scroll}>
            <table className={g.tabla}>
              <thead>
                <tr>
                  <th>Proveedor</th>
                  <th>Contacto</th>
                  <th className={g.num}>Órdenes</th>
                  <th>Estado</th>
                  <th aria-label="Acciones" />
                </tr>
              </thead>
              <tbody>
                {filtrados.map((p) => (
                  <tr key={p.id} data-inactivo={!p.activo || undefined}>
                    <td>
                      <b>{p.nombreFantasia || p.razonSocial}</b>
                      <small>
                        {p.rut}
                        {p.nombreFantasia ? ` · ${p.razonSocial}` : ""}
                      </small>
                    </td>
                    <td>
                      {p.contacto || "—"}
                      {p.celular && <small>Celular {p.celular}</small>}
                      {p.telefono && <small>Fijo {p.telefono}</small>}
                      {p.email && <small>{p.email}</small>}
                    </td>
                    <td className={g.num}>{p.ordenes}</td>
                    <td>
                      <span
                        className={g.estado}
                        data-tono={p.activo ? "ok" : undefined}
                      >
                        {p.activo ? "Activo" : "Inactivo"}
                      </span>
                      {p.rechazosPendientes > 0 && (
                        <Link href="/privada/productos-rechazados">
                          <small>
                            {p.rechazosPendientes} rechazos pendientes
                          </small>
                        </Link>
                      )}
                    </td>
                    <td>
                      <button
                        type="button"
                        className={g.boton}
                        aria-label={`Editar ${p.razonSocial}`}
                        onClick={() => {
                          setError("");
                          setForm(p);
                        }}
                      >
                        <Pencil aria-hidden size={14} /> Editar
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="pos-empty">
            {busqueda
              ? "No hay proveedores que coincidan."
              : "Aún no hay proveedores. Crea el primero para emitir órdenes de compra."}
          </p>
        )}
      </section>

      <Modal
        open={form !== null}
        onOpenChange={(o) => !ocupado && !o && setForm(null)}
        title={form?.id ? "Editar proveedor" : "Nuevo proveedor"}
        description="El RUT identifica al proveedor en órdenes y devoluciones."
      >
        {form && (
          <form
            className={g.form}
            onSubmit={(e) => {
              e.preventDefault();
              void guardar();
            }}
          >
            {error && (
              <p className={g.error} role="alert">
                {error}
              </p>
            )}
            <div className={g.campos}>
              <label htmlFor={`${id}-rut`}>
                RUT
                <input
                  id={`${id}-rut`}
                  value={form.rut}
                  placeholder="76.123.456-7"
                  onChange={(e) =>
                    setForm({ ...form, rut: formatRut(e.target.value) })
                  }
                />
              </label>
              {CAMPOS.map(({ k, label, max, type, placeholder, prefijo }) => {
                const valor = String(form[k] ?? "");
                const input = (
                  <input
                    id={`${id}-${k}`}
                    value={prefijo ? numeroSinPrefijo(valor, prefijo) : valor}
                    maxLength={max}
                    type={type ?? "text"}
                    inputMode={prefijo ? "tel" : undefined}
                    placeholder={placeholder}
                    onChange={(e) => {
                      const escrito = e.target.value;
                      const numero = prefijo
                        ? numeroSinPrefijo(escrito, prefijo)
                        : escrito;
                      setForm({
                        ...form,
                        [k]:
                          prefijo && numero.trim()
                            ? `${prefijo}${numero}`
                            : numero,
                      });
                    }}
                  />
                );
                return (
                  <label key={k} htmlFor={`${id}-${k}`}>
                    {k === "celular" && !form.id
                      ? "Celular (obligatorio)"
                      : label}
                    {prefijo ? (
                      <span className={g.campoConPrefijo}>
                        <span>{prefijo === "+569" ? "+56 9" : prefijo}</span>
                        {input}
                      </span>
                    ) : (
                      input
                    )}
                  </label>
                );
              })}
            </div>
            <label className={g.check}>
              <input
                type="checkbox"
                checked={form.activo}
                onChange={(e) => setForm({ ...form, activo: e.target.checked })}
              />
              Proveedor activo
            </label>
            <button type="submit" className={g.primario} disabled={ocupado}>
              Guardar proveedor
            </button>
          </form>
        )}
      </Modal>
    </section>
  );
}
