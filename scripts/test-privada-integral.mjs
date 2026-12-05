// Usa solo fixtures con identificadores propios; no cambia cuentas ni ventas existentes.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import dotenv from "dotenv";
import ExcelJS from "exceljs";
import jwt from "jsonwebtoken";
import pg from "pg";

dotenv.config({ quiet: true });
let db = new pg.Client({
  connectionString: process.env.DATABASE_URL_PRIVADA,
  connectionTimeoutMillis: 5000,
});
await db.connect();
let falloConexion = false;
db.on("error", () => {
  falloConexion = true;
});
const nombre = `INTEGRAL-PRIVADA-${randomUUID()}`;
const permisos = [
  "pos",
  "ventas",
  "indicadores",
  "inventario",
  "inventario_configurar",
  "inventario_liberar",
  "compras",
  "proveedores",
  "caja",
  "devoluciones",
  "ventas_anular",
];
const clavesRecepcion = [];
const manifiesto = join(tmpdir(), `${nombre}.json`);
const ids = new Proxy(
  {},
  {
    set(target, key, value) {
      target[key] = value;
      writeFileSync(
        manifiesto,
        JSON.stringify({ nombre, ids: target, clavesRecepcion }),
      );
      return true;
    },
  },
);
const una = async (sql, valores = []) => (await db.query(sql, valores)).rows[0];
let cookie;
async function api(
  path,
  body,
  status = 200,
  method = "POST",
  session = cookie,
) {
  const r = await fetch(`http://localhost:3000/api/privada/${path}`, {
    method,
    headers: { cookie: session ?? "", "Content-Type": "application/json" },
    ...(body && { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(60000),
  });
  const d = await r.json();
  if (status !== null)
    assert.equal(r.status, status, `${method} ${path}: ${JSON.stringify(d)}`);
  return { status: r.status, data: d };
}
async function stock() {
  return Number(
    (
      await una(
        'SELECT COALESCE(sum(cantidad),0)::int AS n FROM "Stock" WHERE "loteId" IN (SELECT id FROM "Lote" WHERE "medicamentoId"=$1)',
        [ids.producto],
      )
    ).n,
  );
}
async function vender(cantidad, descuento = 0, metodoPago = "EFECTIVO") {
  const p = (
    await api("ventas/preparar", {
      sucursalId: ids.sucursal,
      items: [{ medicamentoId: ids.producto, cantidad }],
    })
  ).data;
  const body = {
    sucursalId: ids.sucursal,
    items: [{ medicamentoId: ids.producto, cantidad }],
    lotes: p.sugeridos.map((l) => ({
      medicamentoId: ids.producto,
      stockId: l.stockId,
      cantidad: l.cantidad,
    })),
    metodoPago,
    recibido: p.total - descuento,
    descuento,
    totalEsperado: p.total - descuento,
    claveOperacion: randomUUID(),
    confirmacionFisica: true,
    documento: { tipo: "BOLETA" },
  };
  const venta = (await api("ventas", body, 201)).data;
  assert.equal((await api("ventas", body, 201)).data.id, venta.id);
  return venta;
}
try {
  ids.rol = (
    await una(
      'INSERT INTO "Rol" (nombre, permisos) VALUES ($1,$2) RETURNING id',
      [nombre, permisos],
    )
  ).id;
  ids.sucursal = (
    await una('INSERT INTO "Sucursal" (nombre) VALUES ($1) RETURNING id', [
      nombre,
    ])
  ).id;
  ids.otraSucursal = (
    await una('INSERT INTO "Sucursal" (nombre) VALUES ($1) RETURNING id', [
      `${nombre}-otra`,
    ])
  ).id;
  ids.ubicacion = (
    await una(
      'INSERT INTO "UbicacionInventario" (nombre,tipo,"sucursalId") VALUES ($1,\'BODEGA\',$2) RETURNING id',
      [nombre, ids.sucursal],
    )
  ).id;
  ids.otraUbicacion = (
    await una(
      'INSERT INTO "UbicacionInventario" (nombre,tipo,"sucursalId") VALUES ($1,\'BODEGA\',$2) RETURNING id',
      [`${nombre}-otra`, ids.otraSucursal],
    )
  ).id;
  ids.usuario = (
    await una(
      'INSERT INTO "Usuario" (rut,nombre,email,password,"rolId","sucursalId","actualizadoEn") VALUES ($1,$1,$2,$1,$3,$4,NOW()) RETURNING id',
      [nombre, `${nombre}@example.invalid`, ids.rol, ids.sucursal],
    )
  ).id;
  cookie = `farmacia_privada_session=${jwt.sign({}, process.env.JWT_SECRET, { subject: String(ids.usuario), issuer: "farmacia-privada", audience: "farmacia-privada", expiresIn: "20m" })}`;
  ids.producto = (
    await una(
      'INSERT INTO "Medicamento" (nombre,"precioVenta","condicionVenta","actualizadoEn") VALUES ($1,1000,\'VENTA_DIRECTA\',NOW()) RETURNING id',
      [nombre],
    )
  ).id;
  ids.proveedor = (
    await una(
      'INSERT INTO "Proveedor" (rut,"razonSocial","actualizadoEn") VALUES ($1,$1,NOW()) RETURNING id',
      [nombre],
    )
  ).id;

  // Compra -> recepción parcial, rechazo, recepción final e idempotencia.
  ids.orden = (
    await api(
      "compras",
      {
        proveedorId: ids.proveedor,
        enviar: false,
        items: [
          { medicamentoId: ids.producto, cantidad: 10, costoUnitario: 500 },
        ],
      },
      201,
    )
  ).data.id;
  await api("compras", { id: ids.orden, accion: "ENVIAR" }, 200, "PATCH");
  const item = await una(
    'SELECT id FROM "OrdenCompraItem" WHERE "ordenId"=$1',
    [ids.orden],
  );
  const vence = new Date();
  vence.setUTCFullYear(vence.getUTCFullYear() + 1);
  const entrada = {
    claveOperacion: randomUUID(),
    guia: nombre,
    ubicacionId: ids.ubicacion,
    lineas: [
      {
        itemId: item.id,
        aceptada: 6,
        rechazada: 1,
        motivoRechazo: "DANO",
        numeroLote: nombre,
        vencimiento: vence.toISOString().slice(0, 10),
      },
    ],
  };
  clavesRecepcion.push(entrada.claveOperacion);
  writeFileSync(manifiesto, JSON.stringify({ nombre, ids, clavesRecepcion }));
  await api(`compras/${ids.orden}/recibir`, entrada);
  await api(`compras/${ids.orden}/recibir`, entrada);
  assert.equal(await stock(), 6);
  assert.equal(
    (await una('SELECT estado FROM "OrdenCompra" WHERE id=$1', [ids.orden]))
      .estado,
    "RECIBIDA_PARCIAL",
  );
  const segundaClave = randomUUID();
  clavesRecepcion.push(segundaClave);
  writeFileSync(manifiesto, JSON.stringify({ nombre, ids, clavesRecepcion }));
  await api(`compras/${ids.orden}/recibir`, {
    ...entrada,
    claveOperacion: segundaClave,
    lineas: [{ ...entrada.lineas[0], aceptada: 3, rechazada: 0 }],
  });
  assert.equal(await stock(), 9);
  assert.equal(
    (await una('SELECT estado FROM "OrdenCompra" WHERE id=$1', [ids.orden]))
      .estado,
    "RECIBIDA",
  );
  const rechazo = await una(
    'SELECT id FROM "ProductoRechazado" WHERE "ordenId"=$1',
    [ids.orden],
  );
  const devProveedor = (
    await api(
      "devoluciones",
      {
        proveedorId: ids.proveedor,
        motivo: "RECHAZADO",
        rechazoIds: [rechazo.id],
        guia: nombre.slice(-36),
      },
      201,
    )
  ).data;
  await api(
    "devoluciones",
    {
      id: devProveedor.id,
      notaCredito: nombre.slice(-36),
      montoNotaCredito: 500,
    },
    200,
    "PATCH",
  );
  console.log(
    "OK compra, recepción parcial/total, reintento y devolución a proveedor.",
  );

  // Venta con descuento, comprobante interno y devolución con efectivo.
  await api("caja", { accion: "ABRIR", montoInicial: 1000 }, 201);
  ids.venta = (await vender(3, 100)).id;
  assert.equal(await stock(), 6);
  const detalle = await una(
    'SELECT id FROM "DetalleVenta" WHERE "ventaId"=$1 ORDER BY id LIMIT 1',
    [ids.venta],
  );
  const devolver = {
    claveOperacion: randomUUID(),
    ventaId: ids.venta,
    ubicacionId: ids.ubicacion,
    motivo: "Cliente devuelve unidades de prueba",
    metodoPago: "EFECTIVO",
    referencia: nombre,
    confirmado: true,
    lineas: [{ detalleVentaId: detalle.id, cantidad: 1 }],
  };
  await api("devoluciones-clientes", devolver, 401, "POST", "");
  await db.query('UPDATE "Rol" SET permisos=$1 WHERE id=$2', [
    permisos.filter((p) => p !== "devoluciones"),
    ids.rol,
  ]);
  await api("devoluciones-clientes", devolver, 403);
  await db.query('UPDATE "Rol" SET permisos=$1 WHERE id=$2', [
    permisos,
    ids.rol,
  ]);
  await api("devoluciones-clientes", { ...devolver, confirmado: false }, 400);
  await api(
    "devoluciones-clientes",
    { ...devolver, ubicacionId: ids.otraUbicacion },
    409,
  );
  await api(
    "devoluciones-clientes",
    { ...devolver, lineas: [{ detalleVentaId: detalle.id, cantidad: 4 }] },
    409,
  );
  await db.query('UPDATE "Usuario" SET "sucursalId"=$1 WHERE id=$2', [
    ids.otraSucursal,
    ids.usuario,
  ]);
  await api("devoluciones-clientes", devolver, 409);
  await db.query('UPDATE "Usuario" SET "sucursalId"=$1 WHERE id=$2', [
    ids.sucursal,
    ids.usuario,
  ]);
  const primera = (await api("devoluciones-clientes", devolver, 201)).data;
  assert.equal(primera.monto, 966.67);
  const revisionPrimera = await una(
    'SELECT "revisionId" FROM "DevolucionClienteDetalle" WHERE "devolucionId"=$1',
    [primera.id],
  );
  await api(
    "fefo",
    {
      accion: "APROBAR",
      revisionId: revisionPrimera.revisionId,
      numeroLote: nombre,
      rotulo: vence.toISOString().slice(0, 10),
      motivo: "Intento de reingreso sin procedimiento",
    },
    409,
    "PATCH",
  );
  await api(
    "fefo",
    {
      accion: "RECHAZAR",
      revisionId: revisionPrimera.revisionId,
      motivo: "Unidades recibidas no aptas para reingreso",
    },
    200,
    "PATCH",
  );
  assert.equal(
    (await api("devoluciones-clientes", devolver, 201)).data.id,
    primera.id,
  );
  await api(
    "devoluciones-clientes",
    { ...devolver, motivo: "Datos diferentes con la misma clave" },
    409,
  );
  assert.equal(
    await stock(),
    6,
    "No se reincorporan unidades devueltas al stock disponible",
  );
  await api(
    "ventas",
    { id: ids.venta, motivo: "Intento de doble reversa" },
    409,
    "PATCH",
  );
  const restantes = {
    ...devolver,
    claveOperacion: randomUUID(),
    lineas: [{ detalleVentaId: detalle.id, cantidad: 2 }],
  };
  const simultaneas = await Promise.all([
    api("devoluciones-clientes", restantes, null),
    api(
      "devoluciones-clientes",
      { ...restantes, claveOperacion: randomUUID() },
      null,
    ),
  ]);
  assert.deepEqual(simultaneas.map((r) => r.status).sort(), [201, 409]);
  const consulta = (
    await api(
      `devoluciones-clientes?ventaId=${ids.venta}`,
      undefined,
      200,
      "GET",
    )
  ).data;
  assert.equal(consulta.reembolsado, 2900);
  assert.equal(consulta.lineas[0].devueltas, 3);
  assert.equal(consulta.devoluciones.length, 2);
  assert.equal(
    Number(
      (
        await una(
          'SELECT sum(monto) AS total FROM "MovimientoCaja" WHERE "usuarioId"=$1 AND tipo=\'EGRESO\'',
          [ids.usuario],
        )
      ).total,
    ),
    2900,
  );
  await api(
    "devoluciones-clientes",
    { ...devolver, claveOperacion: randomUUID() },
    409,
  );
  console.log(
    "OK venta, descuento, reembolso parcial/total, permisos, sucursales, concurrencia e idempotencia.",
  );

  // Anulación sin reingreso; una devolución no puede reembolsar una venta anulada.
  const anulada = await vender(1, 0, "DEBITO");
  await api(
    "ventas",
    { id: anulada.id, motivo: "Anulación de prueba integral" },
    200,
    "PATCH",
  );
  const detalleAnulado = await una(
    'SELECT id FROM "DetalleVenta" WHERE "ventaId"=$1',
    [anulada.id],
  );
  await api(
    "devoluciones-clientes",
    {
      ...devolver,
      claveOperacion: randomUUID(),
      ventaId: anulada.id,
      lineas: [{ detalleVentaId: detalleAnulado.id, cantidad: 1 }],
    },
    409,
  );
  assert.equal(await stock(), 5);
  const cierre = (
    await api("caja", {
      accion: "CERRAR",
      montoContado: 1000,
      observaciones: nombre,
    })
  ).data;
  assert.equal(cierre.esperado, 1000);
  assert.equal(cierre.diferencia, 0);
  const otra = await vender(1, 0, "DEBITO");
  const detalleOtra = await una(
    'SELECT id FROM "DetalleVenta" WHERE "ventaId"=$1',
    [otra.id],
  );
  const otraDev = {
    ...devolver,
    claveOperacion: randomUUID(),
    ventaId: otra.id,
    lineas: [{ detalleVentaId: detalleOtra.id, cantidad: 1 }],
  };
  await api("devoluciones-clientes", otraDev, 409); // Turno cerrado.
  await api("caja", { accion: "ABRIR", montoInicial: 0 }, 201);
  await api("devoluciones-clientes", otraDev, 409); // Caja sin fondos.
  await api(
    "devoluciones-clientes",
    { ...otraDev, metodoPago: "TRANSFERENCIA" },
    201,
  );
  await api("caja", {
    accion: "CERRAR",
    montoContado: 0,
    observaciones: nombre,
  });
  // Un cierre concurrente no puede guardar un arqueo que ignore un reembolso.
  const turnoCarrera = (
    await api("caja", { accion: "ABRIR", montoInicial: 1000 }, 201)
  ).data.id;
  const ventaCarrera = await vender(1, 0, "DEBITO");
  const detalleCarrera = await una(
    'SELECT id FROM "DetalleVenta" WHERE "ventaId"=$1',
    [ventaCarrera.id],
  );
  const carrera = await Promise.all([
    api(
      "devoluciones-clientes",
      {
        ...devolver,
        ventaId: ventaCarrera.id,
        claveOperacion: randomUUID(),
        lineas: [{ detalleVentaId: detalleCarrera.id, cantidad: 1 }],
      },
      null,
    ),
    api(
      "caja",
      { accion: "CERRAR", montoContado: 1000, observaciones: nombre },
      null,
    ),
  ]);
  assert.ok([201, 409].includes(carrera[0].status));
  assert.ok([200, 409].includes(carrera[1].status));
  const egresoCarrera = Number(
    (
      await una(
        'SELECT COALESCE(sum(monto),0) AS total FROM "MovimientoCaja" WHERE "turnoId"=$1 AND tipo=\'EGRESO\'',
        [turnoCarrera],
      )
    ).total,
  );
  let turnoFinal = await una(
    'SELECT "montoEsperado","cerradoEn" FROM "TurnoCaja" WHERE id=$1',
    [turnoCarrera],
  );
  if (!turnoFinal.cerradoEn) {
    await api("caja", {
      accion: "CERRAR",
      montoContado: 1000 - egresoCarrera,
      observaciones: nombre,
    });
    turnoFinal = await una(
      'SELECT "montoEsperado","cerradoEn" FROM "TurnoCaja" WHERE id=$1',
      [turnoCarrera],
    );
  }
  assert.equal(Number(turnoFinal.montoEsperado), 1000 - egresoCarrera);
  console.log(
    "OK cierre de caja sin diferencia, fondos insuficientes, transferencia y bloqueo de venta anulada.",
  );

  // Exportaciones y páginas reales: no basta comprobar solo el código HTTP.
  const reporte = await fetch(
    "http://localhost:3000/api/privada/reportes/devoluciones?formato=xlsx",
    { headers: { cookie }, signal: AbortSignal.timeout(60000) },
  );
  assert.equal(reporte.status, 200);
  const libro = new ExcelJS.Workbook();
  await libro.xlsx.load(await reporte.arrayBuffer());
  const texto = JSON.stringify(libro.worksheets[0].getSheetValues());
  assert.ok(
    texto.includes(nombre),
    "El reporte debe contener las referencias de las devoluciones propias",
  );
  const ventasExportadas = await fetch(
    "http://localhost:3000/api/privada/reportes/ventas?formato=xlsx",
    { headers: { cookie }, signal: AbortSignal.timeout(60000) },
  );
  assert.equal(ventasExportadas.status, 200);
  const ventasXlsx = new ExcelJS.Workbook();
  await ventasXlsx.xlsx.load(await ventasExportadas.arrayBuffer());
  const filasVentas = [];
  ventasXlsx.worksheets[0].eachRow((r) => {
    if (typeof r.getCell(1).value === "number") filasVentas.push(r.values);
  });
  assert.ok(
    !filasVentas.some((r) => r[1] === anulada.id),
    "Las ventas anuladas no suman al reporte",
  );
  const filaReembolsada = filasVentas.find((r) => r[1] === ids.venta);
  assert.ok(filaReembolsada);
  assert.equal(
    filaReembolsada.at(-1),
    0,
    "El neto cobrado descuenta los reembolsos",
  );
  const pdf = await fetch(
    "http://localhost:3000/api/privada/reportes/devoluciones?formato=pdf",
    { headers: { cookie }, signal: AbortSignal.timeout(60000) },
  );
  assert.equal(pdf.status, 200);
  assert.ok(
    Buffer.from(await pdf.arrayBuffer())
      .subarray(0, 4)
      .toString() === "%PDF",
  );
  for (const path of [
    `devoluciones-de-clientes?venta=${ids.venta}`,
    `historial-y-reportes/${ids.venta}`,
    "caja-del-dia",
    "compras",
    "historial-y-reportes",
  ]) {
    const r = await fetch(`http://localhost:3000/privada/${path}`, {
      headers: { cookie },
      redirect: "manual",
      signal: AbortSignal.timeout(60000),
    });
    const html = await r.text();
    assert.equal(r.status, 200, path);
    assert.ok(
      !/PrismaClientValidationError|Unknown argument|"environmentName":"Server","error"/.test(
        html,
      ),
      `Error SSR: ${path}`,
    );
    if (path.startsWith("historial-y-reportes/")) {
      assert.ok(html.includes("Comprobante interno de venta"));
      assert.ok(!html.includes("SII"));
    }
  }
  console.log(
    "OK reportes XLSX/PDF y páginas reales de compra, venta, devolución, caja e historial.",
  );
} finally {
  if (falloConexion) {
    db = new pg.Client({
      connectionString: process.env.DATABASE_URL_PRIVADA,
      connectionTimeoutMillis: 5000,
    });
    db.on("error", () => {});
    try {
      await db.connect();
    } catch {
      throw new Error(
        `Se perdió la conexión. La limpieza de los fixtures queda pendiente; identificadores guardados en ${manifiesto}`,
      );
    }
  }
  // Todo lo borrado se identifica por el usuario, producto o proveedor creados en esta ejecución.
  if (ids.usuario) {
    await db.query(
      'DELETE FROM "DevolucionClienteDetalle" WHERE "devolucionId" IN (SELECT id FROM "DevolucionCliente" WHERE "usuarioId"=$1)',
      [ids.usuario],
    );
    await db.query('DELETE FROM "DevolucionCliente" WHERE "usuarioId"=$1', [
      ids.usuario,
    ]);
    await db.query(
      'DELETE FROM "RevisionInventario" WHERE "registradoPor"=$1',
      [ids.usuario],
    );
    await db.query(
      'DELETE FROM "OperacionRecepcion" WHERE clave = ANY($1::text[])',
      [clavesRecepcion],
    );
    await db.query('DELETE FROM "MovimientoStock" WHERE "usuarioId"=$1', [
      ids.usuario,
    ]);
    await db.query(
      'DELETE FROM "DetalleVenta" WHERE "ventaId" IN (SELECT id FROM "Venta" WHERE "usuarioId"=$1)',
      [ids.usuario],
    );
    await db.query('DELETE FROM "Venta" WHERE "usuarioId"=$1', [ids.usuario]);
    await db.query('DELETE FROM "TurnoCaja" WHERE "usuarioId"=$1', [
      ids.usuario,
    ]);
  }
  if (ids.proveedor) {
    await db.query(
      'DELETE FROM "DevolucionItem" WHERE "devolucionId" IN (SELECT id FROM "DevolucionProveedor" WHERE "proveedorId"=$1)',
      [ids.proveedor],
    );
    await db.query('DELETE FROM "DevolucionProveedor" WHERE "proveedorId"=$1', [
      ids.proveedor,
    ]);
    await db.query('DELETE FROM "ProductoRechazado" WHERE "proveedorId"=$1', [
      ids.proveedor,
    ]);
    await db.query(
      'DELETE FROM "OrdenCompraItem" WHERE "ordenId" IN (SELECT id FROM "OrdenCompra" WHERE "proveedorId"=$1)',
      [ids.proveedor],
    );
    await db.query('DELETE FROM "OrdenCompra" WHERE "proveedorId"=$1', [
      ids.proveedor,
    ]);
    await db.query('DELETE FROM "Proveedor" WHERE id=$1', [ids.proveedor]);
  }
  if (ids.producto) {
    await db.query(
      'DELETE FROM "Stock" WHERE "loteId" IN (SELECT id FROM "Lote" WHERE "medicamentoId"=$1)',
      [ids.producto],
    );
    await db.query('DELETE FROM "Lote" WHERE "medicamentoId"=$1', [
      ids.producto,
    ]);
    await db.query('DELETE FROM "Medicamento" WHERE id=$1', [ids.producto]);
  }
  if (ids.usuario)
    await db.query('DELETE FROM "Usuario" WHERE id=$1', [ids.usuario]);
  if (ids.rol) await db.query('DELETE FROM "Rol" WHERE id=$1', [ids.rol]);
  for (const id of [ids.ubicacion, ids.otraUbicacion].filter(Boolean))
    await db.query('DELETE FROM "UbicacionInventario" WHERE id=$1', [id]);
  for (const id of [ids.sucursal, ids.otraSucursal].filter(Boolean))
    await db.query('DELETE FROM "Sucursal" WHERE id=$1', [id]);
  await db.end();
  rmSync(manifiesto, { force: true });
  console.log("Fixtures propios eliminados.");
}
