// Prueba HTTP sobre localhost:3000. Solo crea y elimina sus propios registros.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import dotenv from "dotenv";
import jwt from "jsonwebtoken";
import pg from "pg";

dotenv.config({ quiet: true });
const db = new pg.Client({
  connectionString: process.env.DATABASE_URL_PRIVADA,
});
await db.connect();
const prefijo = `test-almacen-${randomUUID()}`;
const ids = {
  usuarios: [],
  sucursales: [],
  ubicaciones: [],
  geograficas: [],
  productos: [],
  roles: [],
};
const first = async (sql, values = []) => (await db.query(sql, values)).rows[0];
const cookie = (id) =>
  `farmacia_privada_session=${jwt.sign({}, process.env.JWT_SECRET, { subject: String(id), issuer: "farmacia-privada", audience: "farmacia-privada", expiresIn: "10m" })}`;
let sesion;
async function api(body, expected = 200, path = "fefo", method = "PATCH") {
  const response = await fetch(`http://localhost:3000/api/privada/${path}`, {
    method,
    headers: { cookie: sesion, "Content-Type": "application/json" },
    ...(body && { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(60_000),
  });
  const data = await response.json();
  assert.equal(response.status, expected, JSON.stringify(data));
  return data;
}
const estado = (tipo, id, activa, expected = 200) =>
  api({ accion: "ESTADO_ALMACEN", tipo, id, activa }, expected);
try {
  const rol = await first('SELECT id FROM "Rol" WHERE nombre=$1', [
    "Administrador",
  ]);
  assert.ok(rol, "Falta el rol Administrador.");
  const admin = await first(
    'INSERT INTO "Usuario" (rut,nombre,email,password,"rolId","actualizadoEn") VALUES ($1,$1,$2,$1,$3,NOW()) RETURNING id',
    [prefijo, `${prefijo}@example.invalid`, rol.id],
  );
  ids.usuarios.push(admin.id);
  sesion = cookie(admin.id);
  for (const sufijo of ["centro", "norte"]) {
    await api({
      accion: "SUCURSAL",
      nombre: `${prefijo}-${sufijo}`,
      alertasDias: [7, 30],
      permiteExcepcion: false,
      permiteReingreso: false,
      procedimiento: "",
      ubicacionGeograficaId: null,
    });
    const sucursal = await first('SELECT id FROM "Sucursal" WHERE nombre=$1', [
      `${prefijo}-${sufijo}`,
    ]);
    ids.sucursales.push(sucursal.id);
  }
  const [centro, norte] = ids.sucursales;
  await api({
    accion: "UBICACION_GEOGRAFICA",
    nombre: `${prefijo}-Temuco`,
    sucursalIds: [centro, norte, centro],
  });
  const geo = await first(
    'SELECT id FROM "UbicacionGeografica" WHERE nombre=$1',
    [`${prefijo}-Temuco`],
  );
  ids.geograficas.push(geo.id);
  assert.equal(
    (
      await first(
        'SELECT count(*)::int AS total FROM "Sucursal" WHERE "ubicacionGeograficaId"=$1',
        [geo.id],
      )
    ).total,
    2,
  );
  await api({
    accion: "UBICACION_GEOGRAFICA",
    id: geo.id,
    nombre: `${prefijo}-Temuco editado`,
    sucursalIds: [centro, norte],
  });
  await estado("geografica", geo.id, false, 409);
  await api({
    accion: "CREAR_UBICACION",
    nombre: `${prefijo}-bodega`,
    tipo: "BODEGA",
    sucursalId: centro,
  });
  const bodega = await first(
    'SELECT id FROM "UbicacionInventario" WHERE nombre=$1',
    [`${prefijo}-bodega`],
  );
  ids.ubicaciones.push(bodega.id);
  await api({
    accion: "EDITAR_UBICACION",
    ubicacionId: bodega.id,
    nombre: `${prefijo}-vitrina`,
    tipo: "VITRINA",
    sucursalId: centro,
  });
  assert.equal(
    (
      await first('SELECT tipo FROM "UbicacionInventario" WHERE id=$1', [
        bodega.id,
      ])
    ).tipo,
    "VITRINA",
  );
  await api(
    {
      accion: "EDITAR_UBICACION",
      ubicacionId: bodega.id,
      nombre: `${prefijo}-vitrina`,
      tipo: "VITRINA",
      sucursalId: norte,
    },
    409,
  );

  const producto = await first(
    'INSERT INTO "Medicamento" (nombre,"precioVenta","condicionVenta","actualizadoEn") VALUES ($1,1000,\'VENTA_DIRECTA\',NOW()) RETURNING id',
    [prefijo],
  );
  ids.productos.push(producto.id);
  const lote = await first(
    'INSERT INTO "Lote" ("numeroLote","medicamentoId","fechaVencimiento","rotuloVencimiento","precisionVencimiento",estado) VALUES ($1,$2,\'2029-12-31\',\'31/12/2029\',\'DIA\',\'APTO\') RETURNING id',
    [prefijo, producto.id],
  );
  await db.query(
    'INSERT INTO "Stock" ("loteId","ubicacionId",cantidad,"fechaRecepcion") VALUES ($1,$2,9,NOW())',
    [lote.id, bodega.id],
  );
  const plan = {
    sucursalId: centro,
    items: [{ medicamentoId: producto.id, cantidad: 1 }],
  };
  assert.equal(
    (await api(plan, 200, "ventas/preparar", "POST")).sugeridos.length,
    1,
  );
  await estado("ubicacion", bodega.id, false);
  assert.equal(
    (await api(plan, 200, "ventas/preparar", "POST")).sugeridos.length,
    0,
  );
  await api(
    {
      medicamentoId: producto.id,
      ubicacionId: bodega.id,
      cantidad: 1,
      numeroLote: prefijo,
      rotuloVencimiento: "2029-12-31",
      precisionVencimiento: "DIA",
      fechaFabricacion: "2026-01-01",
      fechaRecepcion: new Date().toISOString(),
      verificado: true,
      motivo: "Prueba de ubicación inactiva",
    },
    409,
    "fefo",
    "POST",
  );
  assert.equal(
    (await first('SELECT cantidad FROM "Stock" WHERE "loteId"=$1', [lote.id]))
      .cantidad,
    9,
  );
  await estado("ubicacion", bodega.id, true);
  assert.equal(
    (await api(plan, 200, "ventas/preparar", "POST")).sugeridos.length,
    1,
  );
  await estado("sucursal", centro, false);
  await api(plan, 409, "ventas/preparar", "POST");
  const meta = await api(null, 200, "fefo?meta=1", "GET");
  assert.ok(!meta.sucursales.some((sucursal) => sucursal.id === centro));
  await estado("sucursal", norte, false);
  await estado("geografica", geo.id, false);
  await estado("sucursal", centro, true, 409);
  await estado("geografica", geo.id, true);
  await estado("sucursal", centro, true);

  const empleadoRol = await first(
    'INSERT INTO "Rol" (nombre,permisos) VALUES ($1,$2) RETURNING id',
    [prefijo, ["inventario", "inventario_configurar"]],
  );
  ids.roles.push(empleadoRol.id);
  const empleado = await first(
    'INSERT INTO "Usuario" (rut,nombre,email,password,"rolId","sucursalId","actualizadoEn") VALUES ($1,$1,$2,$1,$3,$4,NOW()) RETURNING id',
    [
      `${prefijo}-empleado`,
      `${prefijo}-empleado@example.invalid`,
      empleadoRol.id,
      centro,
    ],
  );
  ids.usuarios.push(empleado.id);
  sesion = cookie(empleado.id);
  await estado("sucursal", norte, true, 403);
  await api(
    {
      accion: "UBICACION_GEOGRAFICA",
      nombre: `${prefijo}-no-permitida`,
      sucursalIds: [centro],
    },
    403,
  );
  console.log(
    "PASS: ciudad con varias sucursales, edición, stock separado, desactivación/reactivación, bloqueo de recepción y POS, historial conservado y permisos por sucursal.",
  );
} finally {
  await db.query('DELETE FROM "Stock" WHERE "ubicacionId"=ANY($1::int[])', [
    ids.ubicaciones,
  ]);
  await db.query('DELETE FROM "Lote" WHERE "medicamentoId"=ANY($1::int[])', [
    ids.productos,
  ]);
  await db.query('DELETE FROM "Medicamento" WHERE id=ANY($1::int[])', [
    ids.productos,
  ]);
  await db.query('DELETE FROM "UbicacionInventario" WHERE id=ANY($1::int[])', [
    ids.ubicaciones,
  ]);
  await db.query('DELETE FROM "Usuario" WHERE id=ANY($1::int[])', [
    ids.usuarios,
  ]);
  await db.query('DELETE FROM "Rol" WHERE id=ANY($1::int[])', [ids.roles]);
  await db.query('DELETE FROM "Sucursal" WHERE id=ANY($1::int[])', [
    ids.sucursales,
  ]);
  await db.query('DELETE FROM "UbicacionGeografica" WHERE id=ANY($1::int[])', [
    ids.geograficas,
  ]);
  await db.end();
}
