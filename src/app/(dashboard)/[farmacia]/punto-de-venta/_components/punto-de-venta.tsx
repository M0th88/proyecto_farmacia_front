"use client";
import {
  ArrowRight,
  Barcode,
  FileText,
  History,
  Package,
  Printer,
  RefreshCw,
  ShoppingBag,
  Wallet,
  X,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { AyudaModulo } from "@/components/ayuda-modulo";
import { usePharmacy } from "@/components/pharmacy-provider";
import { LoadingLines } from "@/components/section-loading";
import type { PrivatePermission } from "@/lib/private/permissions";
import {
  type Item,
  type MedioPago,
  mediosPago,
  type Producto,
  type TipoDocumento,
} from "@/lib/types/punto-de-venta";
import {
  calcularTotales,
  camposFacturacion,
  type Facturacion,
  facturacionSchema,
  montoPos,
  pesos,
  tasaIva,
} from "@/lib/validation/punto-de-venta";
import { ClientesPendientes } from "./clientes-pendientes";

import styles from "./punto-de-venta.module.css";

const facturacionVacia: Facturacion = {
  rut: "",
  razonSocial: "",
  giro: "",
  direccion: "",
  comuna: "",
  ciudad: "",
  email: "",
};

type VentaConfirmada = {
  id: number;
  total: number;
  vuelto: number | null;
  cobroId: string;
};

export function PuntoDeVenta({
  permissions,
}: {
  permissions: PrivatePermission[];
}) {
  const pharmacy = usePharmacy();
  const puedeVerHistorial = permissions.includes("ventas");
  const puedeVerStock = permissions.includes("inventario");
  const puedeVerCaja = permissions.includes("caja");
  const [productos, setProductos] = useState<Producto[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  const [busqueda, setBusqueda] = useState("");
  const [codigo, setCodigo] = useState("");
  const [pago, setPago] = useState<MedioPago>("EFECTIVO");
  const [pagoVerificado, setPagoVerificado] = useState(false);
  const [tipoDocumento, setTipoDocumento] = useState<TipoDocumento>("BOLETA");
  const [facturacion, setFacturacion] = useState(facturacionVacia);
  const [descuento, setDescuento] = useState("");
  const [ultimaVenta, setUltimaVenta] = useState<VentaConfirmada | null>(null);
  const [reintentar, setReintentar] = useState(false);
  const [recibido, setRecibido] = useState("");
  const [mensaje, setMensaje] = useState("");
  const [cargando, setCargando] = useState(true);
  const [cobrando, setCobrando] = useState(false);
  const cobro = useRef<{ id: string; body: string } | null>(null);
  const enCurso = useRef(false);
  const bloqueado = cobrando || reintentar;
  const lector = useRef<HTMLInputElement>(null);
  const confirmacion = useRef<HTMLAnchorElement>(null);
  const documentoUrl = ultimaVenta
    ? `/${pharmacy}/historial-y-reportes/${ultimaVenta.id}`
    : "";
  const documentoParams = new URLSearchParams();
  if (ultimaVenta && !puedeVerHistorial)
    documentoParams.set("cobro", ultimaVenta.cobroId);
  const documentoQuery = documentoParams.toString();
  documentoParams.set("imprimir", "1");
  useEffect(() => {
    if (ultimaVenta) confirmacion.current?.focus();
  }, [ultimaVenta]);
  async function cargar() {
    setCargando(true);
    setPagoVerificado(false);
    try {
      const r = await fetch(`/api/${pharmacy}/catalogo`, { cache: "no-store" });
      if (!r.ok) throw new Error("No se pudo cargar el catálogo privado.");
      setProductos(await r.json());
    } catch (e) {
      setMensaje(e instanceof Error ? e.message : "Error de conexión.");
    } finally {
      setCargando(false);
    }
  }
  useEffect(() => {
    fetch(`/api/${pharmacy}/catalogo`, { cache: "no-store" })
      .then(async (r) => {
        if (!r.ok) throw new Error("No se pudo cargar el catálogo privado.");
        return (await r.json()) as Producto[];
      })
      .then(setProductos)
      .catch((e) =>
        setMensaje(e instanceof Error ? e.message : "Error de conexión."),
      )
      .finally(() => setCargando(false));
  }, [pharmacy]);
  const filtrados = useMemo(
    () =>
      productos.filter((p) =>
        `${p.nombre} ${p.codigoBarra ?? ""} ${p.categoria} ${p.concentracion ?? ""}`
          .toLowerCase()
          .includes(busqueda.toLowerCase()),
      ),
    [productos, busqueda],
  );
  const lineas = items
    .map((i) => ({ ...i, producto: productos.find((p) => p.id === i.id) }))
    .filter((x): x is Item & { producto: Producto } => !!x.producto);
  const subtotal =
    lineas.reduce(
      (n, x) => n + Math.round((x.producto.precio ?? 0) * 100) * x.cantidad,
      0,
    ) / 100;
  const importeDescuento = Number(descuento || 0);
  const descuentoValido =
    montoPos.safeParse(importeDescuento).success &&
    importeDescuento <= subtotal;
  const { total, neto, iva } = calcularTotales(
    subtotal,
    descuentoValido ? importeDescuento : 0,
  );
  function agregar(p: Producto) {
    if (bloqueado) return;
    const actual = items.find((i) => i.id === p.id)?.cantidad ?? 0;
    if (p.condicionVenta !== "VENTA_DIRECTA") {
      setMensaje(
        "Este medicamento requiere clasificación o validación de receta antes de venderse.",
      );
      return;
    }
    if (p.precio === null || p.precio <= 0) {
      setMensaje("Configura el precio de este medicamento.");
      return;
    }
    if (actual >= p.stock) {
      setMensaje("No hay más unidades disponibles.");
      return;
    }
    setItems((v) =>
      actual
        ? v.map((i) => (i.id === p.id ? { ...i, cantidad: i.cantidad + 1 } : i))
        : [...v, { id: p.id, cantidad: 1 }],
    );
    setPagoVerificado(false);
    setMensaje("");
  }
  function escanear() {
    const valor = codigo.trim();
    if (!valor) return;
    const p = productos.find((x) => x.codigoBarra === valor);
    if (p) agregar(p);
    else setMensaje(`Código ${valor} no encontrado.`);
    setCodigo("");
    lector.current?.focus();
  }
  function cambiar(id: number, n: number) {
    if (bloqueado) return;
    const p = productos.find((x) => x.id === id);
    setPagoVerificado(false);
    if (n <= 0) setItems((v) => v.filter((x) => x.id !== id));
    else if (p && n <= p.stock) {
      setItems((v) => v.map((x) => (x.id === id ? { ...x, cantidad: n } : x)));
      setMensaje("");
    } else setMensaje("La cantidad supera el stock disponible.");
  }
  async function cobrar() {
    if (enCurso.current) return;
    if (!cobro.current) {
      if (!lineas.length || lineas.length !== items.length) {
        setMensaje(
          "Quita del carrito los productos que ya no están disponibles.",
        );
        return;
      }
      if (!montoPos.safeParse(subtotal).success || !descuentoValido) {
        setMensaje("Revisa el subtotal y el importe del descuento.");
        return;
      }
      if (
        pago === "EFECTIVO" &&
        (!recibido ||
          !montoPos.safeParse(Number(recibido)).success ||
          Number(recibido) < total)
      ) {
        setMensaje("Ingresa un importe válido que cubra el total.");
        return;
      }
      if (pago !== "EFECTIVO" && !pagoVerificado) {
        setMensaje(
          "Confirma que el pago fue recibido antes de registrar la venta.",
        );
        return;
      }
      const datos = facturacionSchema.safeParse(facturacion);
      if (tipoDocumento === "FACTURA" && !datos.success) {
        const problema = datos.error.issues[0];
        const campo = camposFacturacion.find(
          ({ nombre }) => nombre === problema?.path[0],
        );
        setMensaje(
          campo
            ? `Revisa el campo de facturación «${campo.etiqueta}».`
            : "Revisa los datos de facturación.",
        );
        return;
      }
      const cobroId = crypto.randomUUID();
      const body = JSON.stringify({
        cobroId,
        metodoPago: pago,
        recibido: pago === "EFECTIVO" ? Number(recibido) : undefined,
        descuento: importeDescuento,
        totalEsperado: total,
        documento:
          tipoDocumento === "FACTURA" && datos.success
            ? { tipo: tipoDocumento, facturacion: datos.data }
            : { tipo: "BOLETA" },
        items: lineas.map(({ id, cantidad }) => ({
          medicamentoId: id,
          cantidad,
        })),
      });
      cobro.current = { id: cobroId, body };
    }

    enCurso.current = true;
    setCobrando(true);
    setMensaje("");
    try {
      const solicitud = cobro.current;
      const respuesta = await fetch(`/api/${pharmacy}/ventas`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: solicitud.body,
        signal: AbortSignal.timeout(15000),
      });
      const data = await respuesta.json();
      if (!respuesta.ok) {
        if (
          [400, 409].includes(respuesta.status) ||
          ([401, 403].includes(respuesta.status) && !reintentar)
        ) {
          cobro.current = null;
          setReintentar(false);
        }
        if (respuesta.status === 401 && reintentar) {
          setMensaje(
            "Inicia sesión en otra pestaña y luego reintenta el mismo cobro.",
          );
          return;
        }
        throw new Error(data.error ?? "No se pudo confirmar el cobro.");
      }
      cobro.current = null;
      setReintentar(false);
      setUltimaVenta({ ...data, cobroId: solicitud.id });
      setItems([]);
      setRecibido("");
      setDescuento("");
      setTipoDocumento("BOLETA");
      setFacturacion(facturacionVacia);
      setPagoVerificado(false);
      await cargar();
    } catch (error) {
      setReintentar(!!cobro.current);
      setMensaje(
        cobro.current
          ? "El registro del cobro está sin confirmar. Usa «Reintentar el mismo cobro»."
          : error instanceof Error
            ? error.message
            : "No se pudo registrar la venta.",
      );
    } finally {
      enCurso.current = false;
      setCobrando(false);
    }
  }
  return (
    <section className={`pos-shell ${styles.workspace}`}>
      <header className="pos-header">
        <div>
          <div className={styles.heading}>
            <div className={styles.brandIcon}>
              <Barcode size={28} aria-hidden="true" />
            </div>
            <div>
              <small className={styles.eyebrow}>PUNTO DE VENTA</small>
              <h1>
                POS
                <AyudaModulo modulo="punto-de-venta" />
              </h1>
            </div>
          </div>
          <span>Escanea, prepara el pedido y registra el cobro.</span>
          {(puedeVerHistorial || puedeVerStock || puedeVerCaja) && (
            <nav className="pos-accesos" aria-label="Accesos del POS">
              {puedeVerHistorial && (
                <Link
                  href={`/${pharmacy}/historial-y-reportes#operaciones-recientes`}
                >
                  <History size={18} aria-hidden="true" /> Historial de ventas
                </Link>
              )}
              {puedeVerStock && (
                <Link href={`/${pharmacy}/stocks-y-lotes`}>
                  <Package size={18} aria-hidden="true" /> Stock y lotes
                </Link>
              )}
              {puedeVerCaja && (
                <Link href={`/${pharmacy}/caja-del-dia`}>
                  <Wallet size={18} aria-hidden="true" /> Caja del Día
                </Link>
              )}
            </nav>
          )}
        </div>
        <button disabled={cargando || bloqueado} onClick={() => void cargar()}>
          <RefreshCw size={16} aria-hidden="true" /> Actualizar catálogo
        </button>
      </header>

      {mensaje && (
        <div className="pos-message" role="status">
          {mensaje}
          <button onClick={() => setMensaje("")} aria-label="Cerrar">
            ×
          </button>
        </div>
      )}
      {ultimaVenta && (
        <div className="pos-message pos-confirmacion">
          <div role="status">
            <strong>
              Venta #{ultimaVenta.id} registrada · {pesos(ultimaVenta.total)}
            </strong>
            {ultimaVenta.vuelto !== null && (
              <span> · Vuelto {pesos(ultimaVenta.vuelto)}</span>
            )}
          </div>
          <div className="pos-confirmacion-acciones">
            <Link
              ref={confirmacion}
              href={
                documentoQuery
                  ? `${documentoUrl}?${documentoQuery}`
                  : documentoUrl
              }
              prefetch={false}
            >
              <FileText size={17} aria-hidden="true" />
              Ver documento
            </Link>
            <Link
              className="pos-imprimir"
              href={`${documentoUrl}?${documentoParams}`}
              prefetch={false}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Imprimir (abre en otra pestaña)"
            >
              <Printer size={17} aria-hidden="true" />
              Imprimir
            </Link>
            <button
              type="button"
              onClick={() => setUltimaVenta(null)}
              aria-label="Cerrar confirmación"
            >
              <X size={17} aria-hidden="true" />
            </button>
          </div>
        </div>
      )}
      <div className="pos-grid">
        <section className="pos-panel">
          <div className="pos-title">
            <div>
              <small>01 · CATÁLOGO</small>
              <h2>Medicamentos</h2>
            </div>
            <span>{productos.length} productos</span>
          </div>
          <div className="pos-filters">
            <label>
              Código de barras
              <input
                ref={lector}
                autoFocus
                disabled={bloqueado || cargando}
                value={codigo}
                onChange={(e) => setCodigo(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") escanear();
                }}
                placeholder="Escanea y presiona Enter"
              />
            </label>
            <button disabled={bloqueado || cargando} onClick={escanear}>
              <Barcode size={18} aria-hidden="true" /> Agregar código
            </button>
            <label>
              Buscar producto
              <input
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
                placeholder="Nombre, categoría o código"
              />
            </label>
          </div>
          <div className="pos-list">
            {cargando ? (
              <div role="status" aria-label="Cargando catálogo">
                <LoadingLines />
              </div>
            ) : filtrados.length ? (
              filtrados.map((p) => (
                <article className="pos-product" key={p.id}>
                  <div className="pos-icon">✚</div>
                  <div className="pos-product-name">
                    <small>
                      {p.categoria} · {p.codigoBarra ?? "Sin código"}
                    </small>
                    <h3>{p.nombre}</h3>
                    <span>
                      {p.concentracion ?? "Medicamento"} ·{" "}
                      {(p.condicionVenta ?? "SIN_CLASIFICAR").replaceAll(
                        "_",
                        " ",
                      )}
                    </span>
                  </div>
                  <div className="pos-product-end">
                    <b>{p.precio === null ? "Sin precio" : pesos(p.precio)}</b>
                    <small>
                      {p.stock} disponibles
                      {p.stockMinimo > 0 && p.stock <= p.stockMinimo
                        ? " · Stock bajo"
                        : ""}
                    </small>
                    <button
                      disabled={
                        bloqueado ||
                        (items.find((item) => item.id === p.id)?.cantidad ??
                          0) >= p.stock ||
                        p.precio === null ||
                        p.precio <= 0 ||
                        p.condicionVenta !== "VENTA_DIRECTA"
                      }
                      onClick={() => agregar(p)}
                    >
                      Agregar <ArrowRight size={15} aria-hidden="true" />
                    </button>
                  </div>
                </article>
              ))
            ) : (
              <p>No hay medicamentos que coincidan.</p>
            )}
          </div>
        </section>
        <aside className="pos-panel pos-checkout">
          <div className="pos-title">
            <div>
              <small>02 · TU PEDIDO</small>
              <h2>Venta actual</h2>
            </div>
            <span>{items.reduce((n, i) => n + i.cantidad, 0)} unidades</span>
          </div>
          {!!items.length && (
            <button
              className="pos-limpiar"
              type="button"
              disabled={bloqueado}
              onClick={() => {
                if (!window.confirm("¿Vaciar la venta actual?")) return;
                setItems([]);
                setDescuento("");
                setRecibido("");
                setPagoVerificado(false);
                setTipoDocumento("BOLETA");
                setFacturacion(facturacionVacia);
                setMensaje("");
              }}
            >
              Vaciar venta
            </button>
          )}
          <div className="pos-cart">
            {items
              .filter(
                (item) =>
                  !productos.some((producto) => producto.id === item.id),
              )
              .map(({ id }) => (
                <div key={id} className="pos-line">
                  <span>Producto #{id} fuera del catálogo</span>
                  <button
                    type="button"
                    disabled={bloqueado}
                    onClick={() => cambiar(id, 0)}
                  >
                    Quitar
                  </button>
                </div>
              ))}
            {lineas.length ? (
              lineas.map((x) => (
                <div className="pos-line" key={x.id}>
                  <div>
                    <b>{x.producto.nombre}</b>
                    <small>{pesos(x.producto.precio ?? 0)} c/u</small>
                  </div>
                  <div className="pos-qty">
                    <button
                      disabled={bloqueado}
                      aria-label={`Quitar una unidad de ${x.producto.nombre}`}
                      onClick={() => cambiar(x.id, x.cantidad - 1)}
                    >
                      −
                    </button>
                    {x.cantidad}
                    <button
                      disabled={bloqueado || x.cantidad >= x.producto.stock}
                      aria-label={`Agregar una unidad de ${x.producto.nombre}`}
                      onClick={() => cambiar(x.id, x.cantidad + 1)}
                    >
                      +
                    </button>
                  </div>
                  <strong>
                    {pesos((x.producto.precio ?? 0) * x.cantidad)}
                  </strong>
                </div>
              ))
            ) : (
              <p className="pos-empty">
                <ShoppingBag size={30} strokeWidth={1.5} aria-hidden="true" />
                <strong>Tu próxima venta empieza aquí</strong>
                Escanea un código o agrega un medicamento al carrito.
              </p>
            )}
          </div>
          <fieldset className="pos-controles" disabled={bloqueado}>
            <legend>Descuento, documento y pago</legend>
            <div className="pos-pay">
              <label>
                Descuento (CLP)
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  max={subtotal}
                  value={descuento}
                  onChange={(e) => {
                    setDescuento(e.target.value);
                    setPagoVerificado(false);
                  }}
                  placeholder="0"
                  aria-invalid={!descuentoValido}
                />
              </label>
              <label>
                Documento
                <select
                  value={tipoDocumento}
                  onChange={(e) =>
                    setTipoDocumento(e.target.value as TipoDocumento)
                  }
                >
                  <option value="BOLETA">Boleta</option>
                  <option value="FACTURA">Factura</option>
                </select>
              </label>
            </div>
            {!descuentoValido && (
              <p role="alert">
                Ingresa un descuento válido que no supere el subtotal.
              </p>
            )}
            {tipoDocumento === "FACTURA" && (
              <fieldset className="pos-controles">
                <legend>Datos de facturación</legend>
                <div className="pos-pay">
                  {camposFacturacion.map(({ nombre, etiqueta, maximo }) => (
                    <label key={nombre}>
                      {etiqueta}
                      {nombre === "email" ? " (opcional)" : ""}
                      <input
                        type={nombre === "email" ? "email" : "text"}
                        maxLength={maximo}
                        value={facturacion[nombre]}
                        onChange={(e) =>
                          setFacturacion({
                            ...facturacion,
                            [nombre]: e.target.value,
                          })
                        }
                      />
                    </label>
                  ))}
                </div>
              </fieldset>
            )}
            <p className="pos-footnote">
              La emisión electrónica ante el SII está pendiente. Puedes imprimir
              una vista previa al confirmar.
            </p>
            <div className="pos-pay">
              <label>
                Medio de pago
                <select
                  value={pago}
                  onChange={(e) => {
                    setPago(e.target.value as MedioPago);
                    setPagoVerificado(false);
                  }}
                >
                  {Object.entries(mediosPago).map(([valor, nombre]) => (
                    <option key={valor} value={valor}>
                      {nombre}
                    </option>
                  ))}
                </select>
              </label>
              {pago === "EFECTIVO" && (
                <label>
                  Efectivo recibido
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={recibido}
                    onChange={(e) => setRecibido(e.target.value)}
                    placeholder="0"
                  />
                </label>
              )}
            </div>
            {pago !== "EFECTIVO" && (
              <label className="pos-validar-pago">
                <input
                  type="checkbox"
                  checked={pagoVerificado}
                  onChange={(e) => setPagoVerificado(e.target.checked)}
                />
                Confirmo que recibí el pago en el terminal o en la cuenta
                bancaria.
              </label>
            )}
          </fieldset>
          <div className="pos-importes">
            <div>
              <span>Subtotal con IVA</span>
              <strong>{pesos(subtotal)}</strong>
            </div>
            <div>
              <span>Descuento</span>
              <strong>−{pesos(descuentoValido ? importeDescuento : 0)}</strong>
            </div>
            <div>
              <span>Neto</span>
              <strong>{pesos(neto)}</strong>
            </div>
            <div>
              <span>IVA ({tasaIva} %)</span>
              <strong>{pesos(iva)}</strong>
            </div>
          </div>
          <div className="pos-total">
            <span>Total a pagar</span>
            <strong>{pesos(total)}</strong>
          </div>
          {pago === "EFECTIVO" && (
            <div className="pos-change">
              Vuelto: {pesos(Math.max(0, Number(recibido || 0) - total))}
            </div>
          )}
          <button
            className="pos-charge"
            disabled={
              cobrando ||
              (!reintentar &&
                (cargando ||
                  !lineas.length ||
                  lineas.length !== items.length ||
                  !descuentoValido))
            }
            onClick={() => void cobrar()}
          >
            {cobrando
              ? "Registrando…"
              : reintentar
                ? "Reintentar el mismo cobro"
                : `Confirmar cobro de ${pesos(total)}`}
          </button>
          <p className="pos-footnote">
            Se descuentan primero los lotes vigentes más próximos a vencer.
          </p>
        </aside>
      </div>
      <ClientesPendientes />
    </section>
  );
}
