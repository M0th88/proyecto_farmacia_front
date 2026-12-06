// Prueba el servidor existente con datos temporales en PostgreSQL local.
import assert from "node:assert/strict";
import { randomInt, randomUUID } from "node:crypto";
import bcrypt from "bcrypt";
import dotenv from "dotenv";
import pg from "pg";

dotenv.config({ quiet: true });
const origin = "http://localhost:3000";
const url = new URL(process.env.DATABASE_URL_ASISTENCIAL);
assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(url.hostname));
assert.equal(url.pathname, "/farmacia_asistencial");

const db = new pg.Client({
  connectionString: url.toString(),
  connectionTimeoutMillis: 4000,
});
const tag = `APS-TEST-${randomUUID()}`;
const password = randomUUID();
const loteIds = [];
const medicamentoIds = [];
let pacienteId, programaId, ubicacionId, rolId;
const hoy = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Santiago",
}).format(new Date());
const dia = (offset) =>
  new Date(Date.parse(hoy) + offset * 86_400_000).toISOString().slice(0, 10);
const query = (sql, values = []) => db.query(sql, values);
const id = async (sql, values) => (await query(sql, values)).rows[0].id;
const fetchLocal = (path, options) =>
  fetch(`${origin}${path}`, {
    ...options,
    signal: AbortSignal.timeout(60_000),
  });

function rutDePrueba() {
  const cuerpo = String(randomInt(10000000, 33000000));
  const suma = [...cuerpo]
    .reverse()
    .reduce(
      (total, digit, index) => total + Number(digit) * (2 + (index % 6)),
      0,
    );
  const dv = (11 - (suma % 11)) % 11;
  return `${cuerpo.replace(/\B(?=(\d{3})+(?!\d))/g, ".")}-${dv === 10 ? "K" : dv}`;
}

async function operador(n) {
  const email = `${tag}-${n}@example.invalid`;
  await query(
    'INSERT INTO "Usuario" (rut, nombre, email, password, "rolId", "actualizadoEn") VALUES ($1, $1, $2, $3, $4, NOW())',
    [`${tag}-${n}`, email, await bcrypt.hash(password, 4), rolId],
  );
  const body = new FormData();
  body.set("identifier", email);
  body.set("password", password);
  const response = await fetchLocal("/api/auth/asistencial", {
    method: "POST",
    headers: { origin },
    body,
  });
  assert.equal(response.status, 200, "No se pudo iniciar la sesión de prueba");
  return response.headers.getSetCookie()[0].split(";")[0];
}

async function medicamento(activo) {
  const medicamentoId = await id(
    'INSERT INTO "Medicamento" (nombre, activo, "actualizadoEn") VALUES ($1, $2, NOW()) RETURNING id',
    [tag, activo],
  );
  medicamentoIds.push(medicamentoId);
  await query(
    'INSERT INTO "ProgramaMedicamento" ("programaId", "medicamentoId", "cuotaMensual") VALUES ($1, $2, 30)',
    [programaId, medicamentoId],
  );
  return medicamentoId;
}

async function lote(medicamentoId, fecha, cantidad, bloqueadas = 0) {
  const loteId = await id(
    'INSERT INTO "Lote" ("medicamentoId", "numeroLote", "fechaVencimiento") VALUES ($1, $2, $3) RETURNING id',
    [medicamentoId, randomUUID(), fecha],
  );
  loteIds.push(loteId);
  await query(
    'INSERT INTO "Stock" ("loteId", "ubicacionId", cantidad, "cantidadBloqueada") VALUES ($1, $2, $3, $4)',
    [loteId, ubicacionId, cantidad, bloqueadas],
  );
  return loteId;
}

async function entregar(cookie, input) {
  const response = await fetchLocal("/api/asistencial/dispensaciones", {
    method: "POST",
    headers: { cookie, "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  return { status: response.status, body: await response.json() };
}

await db.connect();
try {
  rolId = await id(
    'INSERT INTO "Rol" (nombre, permisos) VALUES ($1, $2) RETURNING id',
    [tag, ["pos"]],
  );
  const primero = await operador(1);
  const segundo = await operador(2);
  const pacienteRut = rutDePrueba();
  pacienteId = await id(
    'INSERT INTO "Paciente" (rut, nombre, "actualizadoEn") VALUES ($1, $2, NOW()) RETURNING id',
    [pacienteRut, tag],
  );
  programaId = await id(
    `INSERT INTO "ProgramaSalud" (codigo, nombre, tipo) VALUES ($1, $1, 'CRONICO') RETURNING id`,
    [tag],
  );
  await query(
    'INSERT INTO "InscripcionPrograma" ("pacienteId", "programaId", desde) VALUES ($1, $2, $3)',
    [pacienteId, programaId, dia(-1)],
  );
  ubicacionId = await id(
    `INSERT INTO "UbicacionInventario" (nombre, tipo) VALUES ($1, 'BODEGA') RETURNING id`,
    [tag],
  );
  const activo = await medicamento(true);
  const inactivo = await medicamento(false);
  await lote(activo, dia(-1), 20);
  await lote(activo, hoy, 20, 20);
  const venceHoy = await lote(activo, hoy, 2, 1);
  const venceDespues = await lote(activo, dia(1), 3);
  await lote(inactivo, dia(1), 20);
  const ficha = await fetchLocal(
    `/api/asistencial/pacientes?rut=${encodeURIComponent(pacienteRut)}`,
    { headers: { cookie: primero } },
  );
  assert.equal(ficha.status, 200);
  const inventario = (await ficha.json()).programas[0].medicamentos;
  assert.equal(inventario.find((m) => m.id === activo).stock, 4);
  assert.equal(inventario.find((m) => m.id === inactivo).stock, 0);

  const input = {
    claveOperacion: randomUUID(),
    pacienteRut,
    programaId,
    receta: {
      medicoRut: "12.345.678-5",
      medicoNombre: "Médico de prueba",
      fecha: hoy,
    },
    items: [{ medicamentoId: activo, cantidad: 2 }],
  };
  const respuesta = await entregar(primero, input);
  assert.equal(respuesta.status, 201, JSON.stringify(respuesta.body));
  const lineas = await query(
    'SELECT "loteId", cantidad FROM "DispensacionDetalle" WHERE "dispensacionId" = $1 ORDER BY id',
    [respuesta.body.id],
  );
  assert.deepEqual(lineas.rows, [
    { loteId: venceHoy, cantidad: 1 },
    { loteId: venceDespues, cantidad: 1 },
  ]);
  assert.deepEqual(await entregar(primero, input), respuesta);
  assert.equal((await entregar(segundo, input)).status, 409);
  assert.equal(
    (await entregar(primero, { ...input, observaciones: "Otra entrega" }))
      .status,
    409,
  );
  assert.equal(
    (
      await entregar(primero, {
        ...input,
        items: [{ medicamentoId: activo, cantidad: 1 }],
      })
    ).status,
    409,
  );
  assert.equal(
    (
      await entregar(primero, {
        ...input,
        claveOperacion: randomUUID(),
        items: [{ medicamentoId: inactivo, cantidad: 1 }],
      })
    ).status,
    409,
  );

  const unaUnidad = {
    ...input,
    claveOperacion: randomUUID(),
    items: [{ medicamentoId: activo, cantidad: 1 }],
  };
  const mismoEnvio = await Promise.all([
    entregar(primero, unaUnidad),
    entregar(primero, unaUnidad),
  ]);
  assert.equal(mismoEnvio[0].status, 201);
  assert.deepEqual(mismoEnvio[0], mismoEnvio[1]);
  await query(
    'UPDATE "Stock" SET "cantidadBloqueada" = 1 WHERE "loteId" = $1',
    [venceDespues],
  );
  const inmovilizada = await entregar(primero, {
    ...unaUnidad,
    claveOperacion: randomUUID(),
  });
  assert.equal(inmovilizada.status, 409);
  assert.match(inmovilizada.body.error, /Stock insuficiente/);
  await query(
    'UPDATE "Stock" SET "cantidadBloqueada" = 0 WHERE "loteId" = $1',
    [venceDespues],
  );

  const ultimaUnidad = await Promise.all([
    entregar(primero, { ...unaUnidad, claveOperacion: randomUUID() }),
    entregar(segundo, { ...unaUnidad, claveOperacion: randomUUID() }),
  ]);
  assert.deepEqual(ultimaUnidad.map(({ status }) => status).sort(), [201, 409]);

  const saldos = await query(
    'SELECT cantidad, "cantidadBloqueada" FROM "Stock" WHERE "loteId" = ANY($1::int[]) ORDER BY id',
    [loteIds],
  );
  assert.deepEqual(saldos.rows, [
    { cantidad: 20, cantidadBloqueada: 0 },
    { cantidad: 20, cantidadBloqueada: 20 },
    { cantidad: 1, cantidadBloqueada: 1 },
    { cantidad: 0, cantidadBloqueada: 0 },
    { cantidad: 20, cantidadBloqueada: 0 },
  ]);
  assert.equal(
    (
      await query(
        'SELECT count(*)::int AS n FROM "Dispensacion" WHERE "pacienteId" = $1',
        [pacienteId],
      )
    ).rows[0].n,
    3,
  );
  assert.equal(
    (
      await query(
        'SELECT sum(cantidad)::int AS n FROM "MovimientoStock" WHERE "loteId" = ANY($1::int[]) AND tipo = \'SALIDA\'',
        [loteIds],
      )
    ).rows[0].n,
    4,
  );
  const parcialId = await medicamento(true);
  await lote(parcialId, dia(1), 20);
  const parcial = {
    ...input,
    claveOperacion: randomUUID(),
    items: [
      {
        medicamentoId: parcialId,
        prescrita: 90,
        indicacion: "Indicación ficticia de prueba",
        cantidad: 30,
        entregar: 20,
      },
    ],
  };
  assert.equal(
    (
      await entregar(primero, {
        ...parcial,
        items: [{ ...parcial.items[0], prescrita: 29 }],
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await entregar(primero, {
        ...parcial,
        claveOperacion: randomUUID(),
        items: [{ medicamentoId: parcialId, cantidad: 30, entregar: 19 }],
      })
    ).status,
    409,
  );
  const aceptada = await entregar(primero, parcial);
  assert.equal(aceptada.status, 201, JSON.stringify(aceptada.body));
  assert.equal(aceptada.body.entregadas, 20);
  assert.equal(aceptada.body.pendientes, 10);
  assert.deepEqual(await entregar(primero, parcial), aceptada);
  assert.equal(
    (
      await entregar(primero, {
        ...parcial,
        items: [{ ...parcial.items[0], indicacion: "Cambiada" }],
      })
    ).status,
    409,
  );
  const origen = aceptada.body.id;
  assert.equal(
    (await entregar(primero, { ...parcial, claveOperacion: randomUUID() }))
      .status,
    409,
  );

  const saldo = async () =>
    (
      await query(
        'SELECT pendiente FROM "DispensacionSolicitud" WHERE "dispensacionId" = $1',
        [origen],
      )
    ).rows[0].pendiente;
  assert.equal(await saldo(), 10);
  const nuevaRemesa = await lote(parcialId, dia(2), 12);
  const retoma = {
    ...input,
    pendienteId: origen,
    items: [{ medicamentoId: parcialId, cantidad: 10 }],
  };
  assert.equal(
    (
      await entregar(primero, {
        ...retoma,
        claveOperacion: randomUUID(),
        items: [{ ...retoma.items[0], indicacion: "Intento de cambio" }],
      })
    ).status,
    409,
  );
  const completadas = await Promise.all([
    entregar(primero, { ...retoma, claveOperacion: randomUUID() }),
    entregar(segundo, { ...retoma, claveOperacion: randomUUID() }),
  ]);
  assert.deepEqual(completadas.map(({ status }) => status).sort(), [201, 409]);
  assert.equal(await saldo(), 0);
  const completada = completadas.find(({ status }) => status === 201);
  const [original, final] = await Promise.all(
    [origen, completada.body.id].map(async (id) => {
      const r = await fetchLocal(
        `/asistencial/dispensacion/comprobante/${id}`,
        {
          headers: { cookie: primero },
        },
      );
      assert.equal(r.status, 200);
      const html = await r.text();
      assert.match(html, /Comprobante de retiro/);
      assert.match(html, /Descargar PDF/);
      assert.match(html, /Imprimir o guardar como PDF/);
      assert.match(html, /Indicación ficticia de prueba/);
      return html;
    }),
  );
  // Reimprimir la primera entrega conserva el saldo de aquel retiro.
  assert.match(original, /<td>90<\/td><td>30<\/td><td>20<\/td><td>10<\/td>/);
  assert.match(final, /<td>90<\/td><td>10<\/td><td>10<\/td><td>0<\/td>/);
  const rutaPdf = `/api/asistencial/dispensaciones/${origen}/comprobante`;
  const sinSesion = await fetchLocal(rutaPdf);
  assert.equal(sinSesion.status, 401);
  const pdf = await fetchLocal(rutaPdf, { headers: { cookie: primero } });
  assert.equal(pdf.status, 200);
  assert.equal(pdf.headers.get("content-type"), "application/pdf");
  assert.equal(pdf.headers.get("cache-control"), "private, no-store");
  assert.equal(
    pdf.headers.get("content-disposition"),
    `attachment; filename="comprobante-retiro-${origen}.pdf"`,
  );
  assert.equal(
    Buffer.from(await pdf.arrayBuffer())
      .subarray(0, 5)
      .toString(),
    "%PDF-",
  );
  assert.equal(
    (
      await query('SELECT cantidad FROM "Stock" WHERE "loteId" = $1', [
        nuevaRemesa,
      ])
    ).rows[0].cantidad,
    2,
  );

  const sinStock = await medicamento(true);
  const pendiente = await entregar(primero, {
    ...input,
    claveOperacion: randomUUID(),
    items: [{ medicamentoId: sinStock, cantidad: 5, entregar: 0 }],
  });
  assert.equal(pendiente.status, 201, JSON.stringify(pendiente.body));
  assert.equal(pendiente.body.entregadas, 0);
  assert.equal(pendiente.body.pendientes, 5);
  assert.equal(
    (
      await query(
        'SELECT 1 FROM "DispensacionDetalle" WHERE "dispensacionId" = $1',
        [pendiente.body.id],
      )
    ).rowCount,
    0,
  );
  const fichaActualizada = await fetchLocal(
    `/api/asistencial/pacientes?rut=${encodeURIComponent(pacienteRut)}`,
    { headers: { cookie: primero } },
  );
  assert.equal(fichaActualizada.status, 200);
  const pendientesVisibles = (await fichaActualizada.json()).pendientes;
  assert.ok(!pendientesVisibles.some((p) => p.id === origen));
  assert.ok(pendientesVisibles.some((p) => p.id === pendiente.body.id));
  const [bandeja, retomar, campana] = await Promise.all([
    fetchLocal("/asistencial/dispensacion?vista=pendientes", {
      headers: { cookie: primero },
    }),
    fetchLocal(`/asistencial/dispensacion?pendiente=${pendiente.body.id}`, {
      headers: { cookie: primero },
    }),
    fetchLocal("/api/asistencial/notificaciones", {
      headers: { cookie: primero },
    }),
  ]);
  assert.equal(bandeja.status, 200);
  assert.match(
    await bandeja.text(),
    new RegExp(`Retomar pendiente #${pendiente.body.id}`),
  );
  assert.equal(retomar.status, 200);
  assert.match(await retomar.text(), /Pendientes del paciente/);
  assert.equal(campana.status, 200);
  assert.ok(
    (await campana.json()).some(
      (alerta) => alerta.ruta === "/dispensacion?vista=pendientes",
    ),
  );
  console.log(
    "Dispensación: FEFO, reintentos, entrega parcial, sin stock, saldo concurrente, bandeja y notificaciones verificados.",
  );
} finally {
  try {
    if (pacienteId) {
      await query(
        'DELETE FROM "Dispensacion" WHERE "pacienteId" = $1 AND "pendienteId" IS NOT NULL',
        [pacienteId],
      );
      await query('DELETE FROM "Dispensacion" WHERE "pacienteId" = $1', [
        pacienteId,
      ]);
      await query('DELETE FROM "Paciente" WHERE id = $1', [pacienteId]);
    }
    if (programaId)
      await query('DELETE FROM "ProgramaSalud" WHERE id = $1', [programaId]);
    await query(
      'DELETE FROM "MovimientoStock" WHERE "loteId" = ANY($1::int[])',
      [loteIds],
    );
    await query('DELETE FROM "Stock" WHERE "loteId" = ANY($1::int[])', [
      loteIds,
    ]);
    await query('DELETE FROM "Lote" WHERE id = ANY($1::int[])', [loteIds]);
    await query('DELETE FROM "Medicamento" WHERE id = ANY($1::int[])', [
      medicamentoIds,
    ]);
    if (ubicacionId)
      await query('DELETE FROM "UbicacionInventario" WHERE id = $1', [
        ubicacionId,
      ]);
    if (rolId) {
      await query('DELETE FROM "Usuario" WHERE "rolId" = $1', [rolId]);
      await query('DELETE FROM "Rol" WHERE id = $1', [rolId]);
    }
  } finally {
    await db.end();
  }
}
