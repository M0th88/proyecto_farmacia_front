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
import { LoadingLines } from "@/components/section-loading";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import type { PrivatePermission } from "@/lib/private/permissions";
import {
  type Item,
  type MedioPago,
  mediosPago,
  type Producto,
  type TipoDocumento,
  type VentaConfirmada,
} from "@/lib/types/punto-de-venta";
import type { RecetaPos } from "@/lib/types/recetas";
import { descuentoConvenio } from "@/lib/validation/convenios";
import {
  calcularTotales,
  camposFacturacion,
  type DocumentoVenta,
  type Facturacion,
  facturacionSchema,
  montoPos,
  pesos,
  tasaIva,
} from "@/lib/validation/punto-de-venta";
import {
  etiquetaTipoReceta,
  hoyChile,
  problemaLineasReceta,
  recetaExigida,
  type TipoReceta,
  tiposReceta,
} from "@/lib/validation/recetas";
import { ClientesPendientes } from "./clientes-pendientes";
import { type ConvenioAplicado, ConvenioCliente } from "./convenio-cliente";
import { FefoConfirmation } from "./fefo-confirmation";
import styles from "./punto-de-venta.module.css";
import { SelectorReceta } from "./selector-receta";

const facturacionVacia: Facturacion = {
  rut: "",
  razonSocial: "",
  giro: "",
  direccion: "",
  comuna: "",
  ciudad: "",
  email: "",
};

export function PuntoDeVentaPrivada({
  permissions,
}: {
  permissions: PrivatePermission[];
}) {
  const puedeVerHistorial = permissions.includes("ventas");
  const puedeVerStock = permissions.includes("inventario");
  const puedeVerCaja = permissions.includes("caja");
  const [branch, setBranch] = useState(0);
  const [puedeElegirSucursal, setPuedeElegirSucursal] = useState(false);
  const [branches, setBranches] = useState<{ id: number; nombre: string }[]>(
    [],
  );
  const [preparing, setPreparing] = useState<DocumentoVenta | null>(null);
  const [operation, setOperation] = useState<"VENTA" | "DISPENSACION">("VENTA");
  const [productos, setProductos] = useState<Producto[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  const [busqueda, setBusqueda] = useState("");
  const [codigo, setCodigo] = useState("");
  const [pago, setPago] = useState<MedioPago>("EFECTIVO");
  const [pagoVerificado, setPagoVerificado] = useState(false);
  const [tipoDocumento, setTipoDocumento] = useState<TipoDocumento>("BOLETA");
  const [facturacion, setFacturacion] = useState(facturacionVacia);
  const [descuento, setDescuento] = useState("");
  const [ultimaVenta, setUltimaVenta] = useState<
    (VentaConfirmada & { cobro: string }) | null
  >(null);
  const [reintentar, setReintentar] = useState(false);
  const [recibido, setRecibido] = useState("");
  const [mensaje, setMensaje] = useState("");
  const [cargando, setCargando] = useState(false);
  const [cargandoSucursales, setCargandoSucursales] = useState(true);
  const [cobrando, setCobrando] = useState(false);
  const [cobroAbierto, setCobroAbierto] = useState(false);
  const [errorCobro, setErrorCobro] = useState("");
  const [consultasPendientes, setConsultasPendientes] = useState<
    Partial<Record<TipoReceta | "convenio", boolean>>
  >({});
  const [recetasPorSucursal, setRecetasPorSucursal] = useState<
    Record<number, Partial<Record<TipoReceta, RecetaPos>>>
  >({});
  const [recetaIdsEnviadas, setRecetaIdsEnviadas] = useState<number[]>([]);
  const [convenio, setConvenio] = useState<ConvenioAplicado | null>(null);
  const bloqueado = cobrando || preparing !== null;
  const consultando = Object.values(consultasPendientes).some(Boolean);
  const impedirCerrarCobro = cobrando || reintentar || consultando;
  const lector = useRef<HTMLInputElement>(null);
  const confirmacion = useRef<HTMLAnchorElement>(null);
  const documentoUrl = ultimaVenta
    ? `/privada/historial-y-reportes/${ultimaVenta.id}?cobro=${ultimaVenta.cobro}`
    : "";
  useEffect(() => {
    if (ultimaVenta) confirmacion.current?.focus();
  }, [ultimaVenta]);
  async function cargar() {
    if (!branch) return;
    setCargando(true);
    setPagoVerificado(false);
    try {
      const r = await fetch(`/api/privada/catalogo?sucursalId=${branch}`, {
        cache: "no-store",
      });
      if (!r.ok) throw new Error("No se pudo cargar el catálogo privado.");
      setProductos(await r.json());
    } catch (e) {
      setMensaje(e instanceof Error ? e.message : "Error de conexión.");
    } finally {
      setCargando(false);
    }
  }
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/privada/fefo?meta=1", {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (r) => {
        if (!r.ok) throw new Error("No se pudieron cargar las sucursales.");
        return (await r.json()) as {
          sucursales: typeof branches;
          puedeElegirSucursal: boolean;
        };
      })
      .then(({ sucursales, puedeElegirSucursal }) => {
        if (controller.signal.aborted) return;
        setPuedeElegirSucursal(puedeElegirSucursal);
        setBranches(sucursales);
        if (sucursales.length === 1) {
          setCargando(true);
          setBranch(sucursales[0].id);
        }
      })
      .catch((e) => {
        if (!controller.signal.aborted) setMensaje(e.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setCargandoSucursales(false);
      });
    return () => controller.abort();
  }, []);
  useEffect(() => {
    if (!branch) return;
    const controller = new AbortController();
    fetch(`/api/privada/catalogo?sucursalId=${branch}`, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (r) => {
        if (!r.ok) throw new Error("No se pudo cargar el catálogo privado.");
        return (await r.json()) as Producto[];
      })
      .then((catalogo) => {
        if (!controller.signal.aborted) setProductos(catalogo);
      })
      .catch((e) => {
        if (!controller.signal.aborted)
          setMensaje(e instanceof Error ? e.message : "Error de conexión.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setCargando(false);
      });
    return () => controller.abort();
  }, [branch]);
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
  // Con convenio, el descuento lo fija el porcentaje y el servidor lo recalcula.
  const importeDescuento = convenio
    ? descuentoConvenio(subtotal, convenio.convenio.porcentaje)
    : Number(descuento || 0);
  const tiposNecesarios = tiposReceta.filter((tipo) =>
    lineas.some(
      ({ producto }) => recetaExigida(producto.condicionVenta) === tipo,
    ),
  );
  const recetasSeleccionadas = recetasPorSucursal[branch];
  const vendible = (p: Producto) =>
    p.condicionVenta === "VENTA_DIRECTA" ||
    recetaExigida(p.condicionVenta ?? "") !== null;
  const descuentoValido =
    montoPos.safeParse(importeDescuento).success &&
    importeDescuento <= subtotal;
  const { total, neto, iva } = calcularTotales(
    subtotal,
    descuentoValido ? importeDescuento : 0,
  );
  function agregar(p: Producto) {
    if (bloqueado || cargando || !branch) return;
    const actual = items.find((i) => i.id === p.id)?.cantidad ?? 0;
    if (!vendible(p)) {
      setMensaje(
        "Este medicamento no tiene condición de venta clasificada; corrígela en Productos y Empaques.",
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
  function cobrar() {
    if (!branch || bloqueado || consultando) return;
    setErrorCobro("");
    if (!lineas.length || lineas.length !== items.length) {
      setErrorCobro(
        "Quita del carrito los productos que ya no están disponibles.",
      );
      return;
    }
    if (!montoPos.safeParse(subtotal).success || !descuentoValido) {
      setErrorCobro("Revisa el subtotal y el importe del descuento.");
      return;
    }
    if (
      pago === "EFECTIVO" &&
      (!recibido ||
        !montoPos.safeParse(Number(recibido)).success ||
        Number(recibido) < total)
    ) {
      setErrorCobro("Ingresa un importe válido que cubra el total.");
      return;
    }
    if (pago !== "EFECTIVO" && !pagoVerificado) {
      setErrorCobro(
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
      setErrorCobro(
        campo
          ? `Revisa el campo de facturación «${campo.etiqueta}».`
          : "Revisa los datos de facturación.",
      );
      return;
    }
    const seleccionadas: RecetaPos[] = [];
    for (const tipo of tiposNecesarios) {
      const receta = recetasSeleccionadas?.[tipo];
      if (!receta)
        return setErrorCobro(
          `Selecciona una ${etiquetaTipoReceta[tipo].toLowerCase()} revisada.`,
        );
      if (receta.vigenteHasta < hoyChile())
        return setErrorCobro(`La receta #${receta.id} está vencida.`);
      const problema = problemaLineasReceta(
        receta,
        lineas
          .filter(
            ({ producto }) => recetaExigida(producto.condicionVenta) === tipo,
          )
          .map(({ id, cantidad, producto }) => ({
            medicamentoId: id,
            cantidad,
            nombre: producto.nombre,
          })),
      );
      if (problema) return setErrorCobro(problema);
      seleccionadas.push(receta);
    }
    if (new Set(seleccionadas.map(({ pacienteRut }) => pacienteRut)).size > 1)
      return setErrorCobro(
        "Las recetas del pedido deben corresponder al mismo paciente.",
      );
    setRecetaIdsEnviadas(seleccionadas.map(({ id }) => id));
    setPreparing(
      tipoDocumento === "FACTURA" && datos.success
        ? { tipo: tipoDocumento, facturacion: datos.data }
        : { tipo: "BOLETA" },
    );
  }
  return (
    <section
      className={`pos-shell ${styles.workspace} ${styles.compact}`}
      data-pos-workspace
    >
      <header className="pos-header">
        <div className={styles.heading}>
          <div className={styles.brandIcon}>
            <Barcode size={22} aria-hidden="true" />
          </div>
          <h1>
            POS
            <AyudaModulo modulo="punto-de-venta" />
          </h1>
        </div>
        {(puedeVerHistorial || puedeVerStock || puedeVerCaja) && (
          <nav className="pos-accesos" aria-label="Accesos del POS">
            {puedeVerHistorial && (
              <Link href="/privada/historial-y-reportes#operaciones-recientes">
                <History size={18} aria-hidden="true" /> Historial
              </Link>
            )}
            {puedeVerStock && (
              <Link href="/privada/stocks-y-lotes">
                <Package size={18} aria-hidden="true" /> Stocks y Lotes
              </Link>
            )}
            {puedeVerCaja && (
              <Link href="/privada/caja-del-dia">
                <Wallet size={18} aria-hidden="true" /> Caja del Día
              </Link>
            )}
          </nav>
        )}
        <div className={styles.toolbar}>
          <label>
            Sucursal que entrega
            <select
              value={branch}
              disabled={
                bloqueado ||
                cargando ||
                cargandoSucursales ||
                !puedeElegirSucursal
              }
              onChange={(e) => {
                const id = Number(e.target.value);
                setCargando(id > 0);
                setPagoVerificado(false);
                setBranch(id);
                setProductos([]);
                setItems([]);
                setMensaje("");
              }}
            >
              <option value={0}>Selecciona una sucursal</option>
              {branches.map((b) => (
                <option value={b.id} key={b.id}>
                  {b.nombre}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            disabled={!branch || cargando || bloqueado}
            onClick={() => void cargar()}
          >
            <RefreshCw size={16} aria-hidden="true" /> Actualizar catálogo
          </button>
        </div>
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
            <Link ref={confirmacion} href={documentoUrl}>
              <FileText size={17} aria-hidden="true" />
              Ver documento
            </Link>
            <Link
              className="pos-imprimir"
              href={`${documentoUrl}&imprimir=1`}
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
      {!cargandoSucursales && !branches.length && (
        <p className={styles.branchNotice}>
          Configura las sucursales y concilia el inventario en Stock y lotes
          antes de operar.
        </p>
      )}
      <div className={styles.sellingGrid}>
        <section className={`pos-panel ${styles.catalog}`}>
          <div className="pos-title">
            <h2 id="pos-catalog-title">Medicamentos</h2>
            <span>{productos.length} productos</span>
          </div>
          <div className="pos-filters">
            <label>
              Código de barras
              <input
                ref={lector}
                autoFocus
                disabled={bloqueado || cargando || !branch}
                value={codigo}
                onChange={(e) => setCodigo(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") escanear();
                }}
                placeholder="Escanea y presiona Enter"
              />
            </label>
            <button
              disabled={bloqueado || cargando || !branch}
              onClick={escanear}
            >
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
          <div
            className={`pos-list ${styles.catalogList}`}
            role="region"
            aria-labelledby="pos-catalog-title"
            tabIndex={0}
          >
            {cargando || cargandoSucursales ? (
              <div role="status" aria-label="Cargando catálogo">
                <LoadingLines />
              </div>
            ) : !branch ? (
              <p>Selecciona una sucursal para ver su stock disponible.</p>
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
                      {[p.concentracion, p.formaFarmaceutica]
                        .filter(Boolean)
                        .join(" · ") || "Medicamento"}{" "}
                      ·{" "}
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
                        !vendible(p)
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
        <aside
          className={`pos-panel ${styles.checkout}`}
          aria-labelledby="pos-checkout-title"
        >
          <div className="pos-title">
            <h2 id="pos-checkout-title">Venta actual</h2>
            <div className={styles.cartActions}>
              <span>{items.reduce((n, i) => n + i.cantidad, 0)} unidades</span>
              {!!items.length && (
                <button
                  className="pos-limpiar"
                  type="button"
                  aria-label="Vaciar venta"
                  disabled={bloqueado}
                  onClick={() => {
                    if (!window.confirm("¿Vaciar la venta actual?")) return;
                    setItems([]);
                    setDescuento("");
                    setRecibido("");
                    setPagoVerificado(false);
                    setTipoDocumento("BOLETA");
                    setFacturacion(facturacionVacia);
                    setRecetasPorSucursal({});
                    setConvenio(null);
                    setMensaje("");
                  }}
                >
                  Vaciar
                </button>
              )}
            </div>
          </div>
          <div
            className={styles.checkoutContent}
            role="region"
            aria-label="Productos de la venta"
            tabIndex={0}
          >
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
                  Escanea un código o agrega un medicamento al carrito.
                </p>
              )}
            </div>
          </div>
          <div className={styles.checkoutFooter}>
            <div className={styles.chargeRow}>
              <div className="pos-total">
                <span>Total a pagar</span>
                <strong>{pesos(total)}</strong>
              </div>
              <Modal
                open={cobroAbierto}
                closeDisabled={impedirCerrarCobro}
                onOpenChange={(open) => {
                  if (impedirCerrarCobro) return;
                  setCobroAbierto(open);
                  setErrorCobro("");
                  if (!open) setPreparing(null);
                }}
                title={preparing ? "Confirmar entrega física" : "Cobrar venta"}
                description={
                  preparing
                    ? "Verifica el número de lote y la cantidad de cada envase antes de confirmar."
                    : "Revisa los datos de la venta y registra el medio de pago."
                }
                className={
                  preparing ? styles.saleModal : styles.saleDetailsModal
                }
                trigger={
                  <button
                    type="button"
                    className="pos-charge"
                    disabled={
                      bloqueado ||
                      cargando ||
                      !branch ||
                      !lineas.length ||
                      lineas.length !== items.length
                    }
                  >
                    Cobrar
                  </button>
                }
              >
                {preparing ? (
                  <div className={styles.lotStep}>
                    <Button
                      variant="outline"
                      autoFocus
                      disabled={cobrando || reintentar}
                      onClick={() => setPreparing(null)}
                    >
                      Volver al cobro
                    </Button>
                    <FefoConfirmation
                      sucursalId={branch}
                      items={lineas.map(({ id, cantidad }) => ({
                        medicamentoId: id,
                        cantidad,
                      }))}
                      metodoPago={pago}
                      recibido={
                        pago === "EFECTIVO" ? Number(recibido) : undefined
                      }
                      tipoOperacion={operation}
                      documento={preparing}
                      recetaIds={recetaIdsEnviadas}
                      clienteRut={convenio?.rut}
                      descuento={importeDescuento}
                      totalEsperado={total}
                      onBusy={setCobrando}
                      onRetry={setReintentar}
                      onSuccess={(venta, cobro) => {
                        setPreparing(null);
                        setCobroAbierto(false);
                        setUltimaVenta({ ...venta, cobro });
                        setItems([]);
                        setRecibido("");
                        setDescuento("");
                        setTipoDocumento("BOLETA");
                        setFacturacion(facturacionVacia);
                        setRecetasPorSucursal({});
                        setRecetaIdsEnviadas([]);
                        setConvenio(null);
                        void cargar();
                      }}
                    />
                  </div>
                ) : (
                  <div className={`private-module ${styles.saleDetails}`}>
                    <div className={styles.saleForm}>
                      {tiposNecesarios.map((tipo) => (
                        <SelectorReceta
                          key={`${branch}-${tipo}`}
                          tipo={tipo}
                          sucursalId={branch}
                          productos={productos}
                          puedeRevisar={permissions.includes("recetas_validar")}
                          seleccionada={recetasSeleccionadas?.[tipo]}
                          onPendingChange={(pending) =>
                            setConsultasPendientes((actual) => ({
                              ...actual,
                              [tipo]: pending,
                            }))
                          }
                          onChange={(receta) =>
                            setRecetasPorSucursal((prev) => ({
                              ...prev,
                              [branch]: { ...prev[branch], [tipo]: receta },
                            }))
                          }
                          disabled={bloqueado}
                        />
                      ))}
                      <ConvenioCliente
                        aplicado={convenio}
                        descuento={importeDescuento}
                        disabled={bloqueado}
                        onPendingChange={(pending) =>
                          setConsultasPendientes((actual) => ({
                            ...actual,
                            convenio: pending,
                          }))
                        }
                        onChange={(c) => {
                          setConvenio(c);
                          setDescuento("");
                          setPagoVerificado(false);
                        }}
                      />
                      <fieldset className="pos-controles" disabled={bloqueado}>
                        <legend>Descuento y documento</legend>
                        <div className="pos-pay">
                          <label>
                            Tipo de operación
                            <select
                              value={operation}
                              onChange={(event) =>
                                setOperation(
                                  event.target.value === "DISPENSACION"
                                    ? "DISPENSACION"
                                    : "VENTA",
                                )
                              }
                            >
                              <option value="VENTA">Venta</option>
                              <option value="DISPENSACION">Dispensación</option>
                            </select>
                          </label>
                          <label>
                            Descuento (CLP)
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              max={subtotal}
                              value={convenio ? importeDescuento : descuento}
                              disabled={convenio !== null}
                              title={
                                convenio
                                  ? "Descuento fijado por el convenio"
                                  : undefined
                              }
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
                                setTipoDocumento(
                                  e.target.value as TipoDocumento,
                                )
                              }
                            >
                              <option value="BOLETA">Boleta</option>
                              <option value="FACTURA">Factura</option>
                            </select>
                          </label>
                        </div>
                        {!descuentoValido && (
                          <p role="alert">
                            Ingresa un descuento válido que no supere el
                            subtotal.
                          </p>
                        )}
                        {tipoDocumento === "FACTURA" && (
                          <fieldset className="pos-controles">
                            <legend>Datos de facturación</legend>
                            <div className="pos-pay">
                              {camposFacturacion.map(
                                ({ nombre, etiqueta, maximo }) => (
                                  <label key={nombre}>
                                    {etiqueta}
                                    {nombre === "email" ? " (opcional)" : ""}
                                    <input
                                      type={
                                        nombre === "email" ? "email" : "text"
                                      }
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
                                ),
                              )}
                            </div>
                          </fieldset>
                        )}
                        <p className="pos-footnote">
                          La emisión electrónica ante el SII está pendiente.
                          Puedes imprimir una vista previa al confirmar.
                        </p>
                      </fieldset>
                      <fieldset className="pos-controles" disabled={bloqueado}>
                        <legend>Pago</legend>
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
                              {Object.entries(mediosPago).map(
                                ([valor, nombre]) => (
                                  <option key={valor} value={valor}>
                                    {nombre}
                                  </option>
                                ),
                              )}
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
                              onChange={(e) =>
                                setPagoVerificado(e.target.checked)
                              }
                            />
                            Confirmo que recibí el pago.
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
                          <strong>
                            −{pesos(descuentoValido ? importeDescuento : 0)}
                          </strong>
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
                      <ClientesPendientes />
                    </div>
                    <div className={styles.saleFooter}>
                      {errorCobro && (
                        <p className={styles.saleError} role="alert">
                          {errorCobro}
                        </p>
                      )}
                      <div className={styles.chargeRow}>
                        <div className="pos-total">
                          <span>Total a pagar</span>
                          <strong>{pesos(total)}</strong>
                        </div>
                        <button
                          type="button"
                          className="pos-charge"
                          disabled={consultando || cargando || !descuentoValido}
                          onClick={cobrar}
                        >
                          Preparar lotes
                        </button>
                      </div>
                      {pago === "EFECTIVO" && (
                        <div className="pos-change">
                          Vuelto:{" "}
                          {pesos(Math.max(0, Number(recibido || 0) - total))}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </Modal>
            </div>
          </div>
        </aside>
      </div>
    </section>
  );
}
