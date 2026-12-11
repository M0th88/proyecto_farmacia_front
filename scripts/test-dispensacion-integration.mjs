// Prueba el servidor existente con datos temporales en PostgreSQL local.
import assert from "node:assert/strict";
import { randomInt, randomUUID } from "node:crypto";
import bcrypt from "bcrypt";
import dotenv from "dotenv";
import ExcelJS from "exceljs";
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
let pacienteId, programaId, ubicacionId, destinoId, rolId, remesaId;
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

async function medicamento(activo, condicion = "RECETA_SIMPLE") {
  const medicamentoId = await id(
    'INSERT INTO "Medicamento" (nombre, activo, "condicionVenta", "actualizadoEn") VALUES ($1, $2, $3, NOW()) RETURNING id',
    [tag, activo, condicion],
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

async function inventarioAsistencial(cookie, path, method = "GET", payload) {
  const response = await fetchLocal(`/api/asistencial/${path}`, {
    method,
    headers: { cookie, "Content-Type": "application/json" },
    body: payload ? JSON.stringify(payload) : undefined,
  });
  return { status: response.status, body: await response.json() };
}

await db.connect();
try {
  rolId = await id(
    'INSERT INTO "Rol" (nombre, permisos) VALUES ($1, $2) RETURNING id',
    [tag, ["pos", "inventario", "inventario_liberar", "contingencia"]],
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
  const vencido = await lote(activo, dia(-1), 20);
  await lote(activo, hoy, 20, 20);
  const recibido = await inventarioAsistencial(primero, "remesas", "POST", {
    guia: tag.slice(-36),
    proveedor: "CENABAST",
    items: [
      {
        medicamentoId: activo,
        ubicacionId,
        numeroLote: tag,
        fechaVencimiento: hoy,
        cantidad: 2,
      },
    ],
  });
  assert.equal(recibido.status, 201, JSON.stringify(recibido.body));
  remesaId = recibido.body.id;
  const venceHoy = await id(
    'SELECT "loteId" AS id FROM "RemesaDetalle" WHERE "remesaId" = $1',
    [remesaId],
  );
  loteIds.push(venceHoy);
  const venceDespues = await lote(activo, dia(1), 3);
  await lote(inactivo, dia(1), 20);
  const stockHoy = await id('SELECT id FROM "Stock" WHERE "loteId" = $1', [
    venceHoy,
  ]);
  const stockVencido = await id('SELECT id FROM "Stock" WHERE "loteId" = $1', [
    vencido,
  ]);
  const buscar = encodeURIComponent(tag);
  const [stocks, cercanos, vencidos] = await Promise.all([
    inventarioAsistencial(primero, `stock-y-lotes?search=${buscar}`),
    inventarioAsistencial(
      primero,
      `cuarentena?vista=SEGREGAR&alerta=amarillo&buscar=${buscar}`,
    ),
    inventarioAsistencial(
      primero,
      `cuarentena?vista=SEGREGAR&alerta=rojo&buscar=${buscar}`,
    ),
  ]);
  assert.equal(stocks.status, 200);
  const filaStock = stocks.body.data.find((row) => row.loteId === venceHoy);
  assert.equal(filaStock.fechaVencimiento, hoy);
  assert.equal(filaStock.diasParaVencer, 0);
  assert.equal(filaStock.estado, "Vence hoy");
  assert.equal(cercanos.status, 200);
  assert.equal(
    cercanos.body.data.find((row) => row.id === stockHoy).vencimiento,
    hoy,
  );
  assert.equal(vencidos.status, 200);
  assert.equal(
    vencidos.body.data.find((row) => row.id === stockVencido).vencimiento,
    dia(-1),
  );
  assert.ok(!vencidos.body.data.some((row) => row.id === stockHoy));
  async function registrarCuarentena(stockId) {
    const registrar = await inventarioAsistencial(
      primero,
      "cuarentena",
      "POST",
      {
        accion: "REGISTRAR",
        stockId,
        tipo: "TRANSITORIA",
        cantidad: 1,
        motivo: tag,
      },
    );
    assert.equal(registrar.status, 200, JSON.stringify(registrar.body));
    return id(
      'SELECT id FROM "CasoCuarentena" WHERE "stockId" = $1 AND "resueltoEn" IS NULL',
      [stockId],
    );
  }
  const liberar = (casoId) =>
    inventarioAsistencial(primero, "cuarentena", "POST", {
      accion: "RESOLVER",
      casoId,
      resolucion: "LIBERADO",
      motivo: tag,
    });
  assert.equal(
    (await liberar(await registrarCuarentena(stockHoy))).status,
    200,
  );
  await registrarCuarentena(stockHoy);
  const casoVencido = await registrarCuarentena(stockVencido);
  assert.equal((await liberar(casoVencido)).status, 409);
  // La entrega de prueba no modifica el lote vencido. Retira el bloqueo de la prueba.
  await query('DELETE FROM "CasoCuarentena" WHERE id = $1', [casoVencido]);
  await query('UPDATE "Stock" SET "cantidadBloqueada" = 0 WHERE id = $1', [
    stockVencido,
  ]);
  const reporte = await fetchLocal(
    "/api/asistencial/reportes/inventario?formato=xlsx",
    {
      headers: { cookie: primero },
    },
  );
  assert.equal(reporte.status, 200);
  const libro = new ExcelJS.Workbook();
  await libro.xlsx.load(Buffer.from(await reporte.arrayBuffer()));
  const filas = libro.worksheets[0].getSheetValues();
  const fila = filas.find(
    (valores) =>
      Array.isArray(valores) && valores.includes(tag) && valores[3] === tag,
  );
  assert.ok(fila, "El reporte incluye el lote de la remesa");
  assert.equal(fila[4], hoy);
  assert.equal(fila[7], "Por vencer (30 días)");

  const ficha = await fetchLocal(
    `/api/asistencial/pacientes?rut=${encodeURIComponent(pacienteRut)}`,
    { headers: { cookie: primero } },
  );
  assert.equal(ficha.status, 200);
  const inventario = (await ficha.json()).programas[0].medicamentos;
  assert.equal(inventario.find((m) => m.id === activo).stock, 4);
  assert.deepEqual(inventario.find((m) => m.id === activo).lotes[0], {
    id: venceHoy,
    numero: tag,
    vence: hoy,
  });
  assert.equal(inventario.find((m) => m.id === inactivo).stock, 0);

  async function registrarReceta(medicamentoId, prescrita, sufijo) {
    const receta = await inventarioAsistencial(primero, "recetas", "POST", {
      folio: `${tag.slice(-30)}-${sufijo}`,
      pacienteRut,
      programaId,
      medicoRut: "12.345.678-5",
      medicoNombre: "Médico de prueba",
      tipo: "CONTINUIDAD",
      emitidaEn: hoy,
      vigenteHasta: dia(30),
      lineas: [
        { medicamentoId, prescrita, indicacion: "Indicación de prueba" },
      ],
    });
    assert.equal(receta.status, 201, JSON.stringify(receta.body));
    return receta.body.id;
  }
  const input = {
    claveOperacion: randomUUID(),
    pacienteRut,
    recetaId: await registrarReceta(activo, 4, "FEFO"),
    items: [{ medicamentoId: activo, solicitada: 2, cantidad: 2 }],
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
        items: [{ medicamentoId: activo, solicitada: 1, cantidad: 1 }],
      })
    ).status,
    409,
  );
  assert.equal(
    (
      await entregar(primero, {
        ...input,
        claveOperacion: randomUUID(),
        items: [{ medicamentoId: inactivo, solicitada: 1, cantidad: 1 }],
      })
    ).status,
    409,
  );

  const unaUnidad = {
    ...input,
    claveOperacion: randomUUID(),
    items: [{ medicamentoId: activo, solicitada: 1, cantidad: 1 }],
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
  const recetaLegada = {
    folio: "LEGADO",
    medicoRut: "12.345.678-5",
    medicoNombre: "Médico de prueba",
    fecha: hoy,
  };
  // Simula pendientes creados antes de registrar recetas como entidades.
  const crearPendienteLegado = async (medicamentoId, solicitada, pendiente) => {
    const registro = await id(
      'INSERT INTO "Dispensacion" ("claveOperacion", "pacienteId", "programaId", "folioReceta", "medicoRut", "medicoNombre", "fechaReceta") VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id',
      [
        randomUUID(),
        pacienteId,
        programaId,
        recetaLegada.folio,
        recetaLegada.medicoRut,
        recetaLegada.medicoNombre,
        hoy,
      ],
    );
    await query(
      'INSERT INTO "DispensacionSolicitud" ("dispensacionId", "medicamentoId", solicitada, pendiente, prescrita, indicacion, "saldoComprobante") VALUES ($1,$2,$3,$4,90,$5,$4)',
      [
        registro,
        medicamentoId,
        solicitada,
        pendiente,
        "Indicación ficticia de prueba",
      ],
    );
    return registro;
  };
  const origen = await crearPendienteLegado(parcialId, 30, 10);
  const loteAnterior = await lote(parcialId, dia(1), 0);
  await query(
    'INSERT INTO "DispensacionDetalle" ("dispensacionId", "medicamentoId", "loteId", "ubicacionId", cantidad) VALUES ($1,$2,$3,$4,20)',
    [origen, parcialId, loteAnterior, ubicacionId],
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
    pacienteRut,
    programaId,
    receta: recetaLegada,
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

  const pendienteLegado = await crearPendienteLegado(
    await medicamento(true),
    5,
    5,
  );
  const fichaActualizada = await fetchLocal(
    `/api/asistencial/pacientes?rut=${encodeURIComponent(pacienteRut)}`,
    { headers: { cookie: primero } },
  );
  assert.equal(fichaActualizada.status, 200);
  const pendientesVisibles = (await fichaActualizada.json()).pendientes;
  assert.ok(!pendientesVisibles.some((p) => p.id === origen));
  assert.ok(pendientesVisibles.some((p) => p.id === pendienteLegado));
  const [bandeja, retomar, campana] = await Promise.all([
    fetchLocal("/asistencial/dispensacion?vista=pendientes", {
      headers: { cookie: primero },
    }),
    fetchLocal(`/asistencial/dispensacion?pendiente=${pendienteLegado}`, {
      headers: { cookie: primero },
    }),
    fetchLocal("/api/asistencial/notificaciones", {
      headers: { cookie: primero },
    }),
  ]);
  assert.equal(bandeja.status, 200);
  assert.match(
    await bandeja.text(),
    new RegExp(`Retomar pendiente #${pendienteLegado}`),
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
  const sinStock = await medicamento(true);
  await query(
    'UPDATE "ProgramaMedicamento" SET "cuotaMensual" = 50 WHERE "programaId" = $1 AND "medicamentoId" = $2',
    [programaId, sinStock],
  );
  const recetaPendiente = await registrarReceta(sinStock, 30, "SALDO");
  const solicitud = {
    pacienteRut,
    recetaId: recetaPendiente,
    claveOperacion: randomUUID(),
    items: [
      {
        medicamentoId: sinStock,
        solicitada: 30,
        cantidad: 0,
        motivo: "FALTA_STOCK",
        proximoPaso: "Esperar reposición",
      },
    ],
  };
  const faltaTotal = await entregar(primero, solicitud);
  assert.equal(faltaTotal.status, 201, JSON.stringify(faltaTotal.body));
  assert.deepEqual(await entregar(primero, solicitud), faltaTotal);
  assert.equal(
    (
      await query(
        'SELECT 1 FROM "DispensacionDetalle" WHERE "dispensacionId" = $1',
        [faltaTotal.body.id],
      )
    ).rowCount,
    0,
  );
  assert.equal(
    (
      await query(
        'SELECT "pendiente" FROM "DispensacionSolicitud" WHERE "dispensacionId" = $1',
        [faltaTotal.body.id],
      )
    ).rows[0].pendiente,
    30,
  );
  const abiertos = await inventarioAsistencial(
    primero,
    "recetas?estado=pendientes",
  );
  assert.equal(
    abiertos.body.filas.find((l) => l.recetaId === recetaPendiente).pendiente,
    30,
  );

  const loteCorregido = await lote(sinStock, dia(1), 20);
  const parcial = await entregar(segundo, {
    ...solicitud,
    claveOperacion: randomUUID(),
    items: [{ ...solicitud.items[0], cantidad: 20 }],
  });
  assert.equal(parcial.status, 201, JSON.stringify(parcial.body));
  const receta = await inventarioAsistencial(
    primero,
    `recetas?rut=${encodeURIComponent(pacienteRut)}&id=${recetaPendiente}`,
  );
  const linea = receta.body[0].lineas[0];
  assert.deepEqual(
    [linea.prescrita, linea.entregada, linea.saldo, linea.pendiente],
    [30, 20, 10, 10],
  );

  await lote(sinStock, dia(1), 15);
  const completar = (cantidad) => ({
    ...solicitud,
    claveOperacion: randomUUID(),
    items: [{ medicamentoId: sinStock, solicitada: cantidad, cantidad }],
  });
  const excedida = await entregar(primero, completar(11));
  assert.equal(excedida.status, 409);
  assert.match(excedida.body.error, /saldo de la receta/);
  await query(
    'UPDATE "ProgramaMedicamento" SET "cuotaMensual" = 20 WHERE "programaId" = $1 AND "medicamentoId" = $2',
    [programaId, sinStock],
  );
  const sobreCuota = await entregar(primero, completar(10));
  assert.equal(sobreCuota.status, 409);
  assert.match(sobreCuota.body.error, /cuota mensual/);
  await query(
    'UPDATE "ProgramaMedicamento" SET "cuotaMensual" = 50 WHERE "programaId" = $1 AND "medicamentoId" = $2',
    [programaId, sinStock],
  );
  const resoluciones = await Promise.all([
    entregar(primero, completar(10)),
    entregar(segundo, completar(10)),
  ]);
  assert.deepEqual(resoluciones.map(({ status }) => status).sort(), [201, 409]);
  const resueltos = await inventarioAsistencial(
    primero,
    "recetas?estado=resueltos",
  );
  const resuelto = resueltos.body.filas.find(
    (l) => l.recetaId === recetaPendiente,
  );
  assert.equal(resuelto.pendiente, 0);
  assert.ok(resuelto.resueltoEn);
  assert.match(resuelto.resueltoPor, /^APS-TEST-/);

  const traza = (input) =>
    inventarioAsistencial(primero, "trazabilidad", "POST", input);
  const enlaceRemesa = await query(
    'SELECT m.origen, m."ubicacionId", m."usuarioId", m."numeroLoteRotulo", m."vencimientoRotulo"::text AS vence, r.guia FROM "MovimientoStock" m JOIN "RemesaDetalle" d ON d.id=m."remesaDetalleId" JOIN "Remesa" r ON r.id=d."remesaId" WHERE m."loteId"=$1',
    [venceHoy],
  );
  assert.equal(enlaceRemesa.rows[0].guia, tag.slice(-36));
  assert.equal(enlaceRemesa.rows[0].origen, "REMESA");
  assert.equal(enlaceRemesa.rows[0].ubicacionId, ubicacionId);
  assert.equal(enlaceRemesa.rows[0].numeroLoteRotulo, tag);
  assert.equal(enlaceRemesa.rows[0].vence, hoy);
  assert.ok(enlaceRemesa.rows[0].usuarioId);
  await assert.rejects(
    query('UPDATE "Lote" SET "fechaVencimiento"=$1 WHERE id=$2', [
      dia(9),
      venceHoy,
    ]),
    { code: "23514" },
  );
  const detalleId = await id(
    'SELECT id FROM "DispensacionDetalle" WHERE "dispensacionId"=$1 AND "loteId"=$2',
    [parcial.body.id, loteCorregido],
  );
  const correccion = {
    accion: "CORREGIR",
    detalleId,
    cantidad: 2,
    destino: "REINGRESO",
    motivo: "Devolución física verificada",
    claveOperacion: randomUUID(),
  };
  const vuelta = await traza(correccion);
  assert.equal(vuelta.status, 201, JSON.stringify(vuelta.body));
  assert.deepEqual(await traza(correccion), vuelta);
  const inmovilizacion = await traza({
    ...correccion,
    cantidad: 3,
    destino: "CUARENTENA",
    claveOperacion: randomUUID(),
  });
  assert.equal(inmovilizacion.status, 201, JSON.stringify(inmovilizacion.body));
  assert.deepEqual(
    (
      await query(
        'SELECT cantidad,"cantidadCorregida" FROM "DispensacionDetalle" WHERE id=$1',
        [detalleId],
      )
    ).rows[0],
    {
      cantidad: 20,
      cantidadCorregida: 5,
    },
  );
  const recetaCorregida = await inventarioAsistencial(
    primero,
    `recetas?rut=${encodeURIComponent(pacienteRut)}&id=${recetaPendiente}`,
  );
  assert.equal(recetaCorregida.body[0].lineas[0].saldo, 5);
  const saldoCorregido = (
    await query(
      'SELECT id,cantidad,"cantidadBloqueada" FROM "Stock" WHERE "loteId"=$1',
      [loteCorregido],
    )
  ).rows[0];
  assert.equal(saldoCorregido.cantidad, 5);
  assert.equal(saldoCorregido.cantidadBloqueada, 3);
  assert.equal(
    (
      await query(
        'SELECT count(*)::int AS n FROM "MovimientoStock" WHERE "dispensacionDetalleId"=$1 AND "correccionId" IS NOT NULL',
        [detalleId],
      )
    ).rows[0].n,
    2,
  );
  destinoId = await id(
    "INSERT INTO \"UbicacionInventario\" (nombre,tipo) VALUES ($1,'BODEGA') RETURNING id",
    [tag + "-destino"],
  );
  const traslado = await traza({
    accion: "TRASLADAR",
    stockId: saldoCorregido.id,
    destinoId,
    cantidad: 1,
    motivo: "Traslado de prueba",
    claveOperacion: randomUUID(),
  });
  assert.equal(traslado.status, 201, JSON.stringify(traslado.body));
  assert.equal(
    (
      await query('SELECT "destinoId" FROM "MovimientoStock" WHERE id=$1', [
        traslado.body.id,
      ])
    ).rows[0].destinoId,
    destinoId,
  );
  const retiro = await traza({
    accion: "RETIRAR",
    loteId: loteCorregido,
    referencia: "ALERTA-SIM",
    motivo: "Retiro de prueba",
  });
  assert.equal(retiro.status, 201, JSON.stringify(retiro.body));
  const fichaRetiro = await inventarioAsistencial(
    primero,
    `pacientes?rut=${encodeURIComponent(pacienteRut)}`,
  );
  assert.ok(
    fichaRetiro.body.programas[0].medicamentos
      .find((m) => m.id === sinStock)
      .lotes.every((l) => l.id !== loteCorregido),
  );
  const queda = (
    await query('SELECT "numeroLote" AS numero FROM "Lote" WHERE id=$1', [
      loteCorregido,
    ])
  ).rows[0].numero;
  const plantilla = await fetchLocal("/api/asistencial/contingencia", {
    headers: { cookie: primero },
  });
  assert.equal(plantilla.status, 200);
  const texto =
    (await plantilla.text()) +
    [
      "RETIRO-TEST",
      new Date(Date.now() - 1000).toISOString(),
      sinStock,
      destinoId,
      queda,
      1,
      "",
      pacienteRut,
      programaId,
      hoy,
      "CONT-TEST",
      "12.345.678-5",
      "Prescriptor de prueba",
      "",
      "",
      "",
    ].join(";");
  const planilla = await inventarioAsistencial(
    primero,
    "contingencia",
    "POST",
    { texto },
  );
  assert.equal(planilla.status, 200, JSON.stringify(planilla.body));
  assert.equal(planilla.body[0].estado, "REVISAR");
  assert.match(planilla.body[0].mensaje, /retirado/);
  await query(
    'UPDATE "Stock" SET "cantidadBloqueada"=cantidad WHERE "loteId" IN (SELECT id FROM "Lote" WHERE "medicamentoId"=$1 AND id<>$2)',
    [sinStock, loteCorregido],
  );
  const entregaRetirada = await entregar(primero, completar(2));
  assert.equal(entregaRetirada.status, 409);
  assert.match(entregaRetirada.body.error, /Stock insuficiente/);
  assert.equal(
    (await traza({ ...correccion, cantidad: 1, claveOperacion: randomUUID() }))
      .status,
    409,
  );

  const controlado = await medicamento(true, "RECETA_CHEQUE");
  const loteControlado = await lote(controlado, dia(1), 3);
  const recetaControlada = await registrarReceta(controlado, 3, "CTRL");
  const operacionControlada = {
    recetaId: recetaControlada,
    pacienteRut,
    claveOperacion: randomUUID(),
    items: [{ medicamentoId: controlado, solicitada: 1, cantidad: 1 }],
  };
  const clasificar = {
    accion: "CLASIFICAR",
    medicamentoId: controlado,
    clase: "ESTUPEFACIENTE",
    referencia: "Clasificación simulada",
  };
  assert.equal((await entregar(primero, operacionControlada)).status, 409);
  assert.equal((await traza(clasificar)).status, 403);
  await query(
    'UPDATE "Rol" SET permisos=array_append(permisos,$1) WHERE id=$2',
    ["controlados_firmar", rolId],
  );
  assert.equal((await traza(clasificar)).status, 201);
  assert.equal(
    (await entregar(primero, { ...operacionControlada, controlada: true }))
      .status,
    409,
  );
  const revision = await traza({
    accion: "REVISAR",
    recetaId: recetaControlada,
    medicamentoId: controlado,
    documento: "RECETA_CHEQUE",
    referencia: "CHEQUE-SIM",
  });
  assert.equal(revision.status, 201, JSON.stringify(revision.body));
  assert.equal((await entregar(primero, operacionControlada)).status, 409);
  assert.equal(
    (await entregar(primero, { ...operacionControlada, controlada: true }))
      .status,
    201,
  );
  assert.deepEqual(
    (
      await query(
        'SELECT m."controlLegal", d."revisionControlId" FROM "MovimientoStock" m JOIN "DispensacionDetalle" d ON d.id=m."dispensacionDetalleId" WHERE m."loteId"=$1',
        [loteControlado],
      )
    ).rows,
    [{ controlLegal: "ESTUPEFACIENTE", revisionControlId: revision.body.id }],
  );
  for (const [ruta, esperado] of [
    [`inventario-historico/lotes/${venceHoy}`, /Remesas de origen/],
    [`inventario-historico/lotes/${loteCorregido}`, /Entregas afectadas/],
    ["retiro-de-mercado", /ALERTA-SIM/],
    ["libro-controlados", /CHEQUE-SIM/],
  ]) {
    const pagina = await fetchLocal(`/asistencial/${ruta}`, {
      headers: { cookie: primero },
    });
    assert.equal(pagina.status, 200);
    assert.match(await pagina.text(), esperado);
  }

  const antigua = await id(
    'INSERT INTO "Dispensacion" ("claveOperacion", "pacienteId", "programaId", "folioReceta", "medicoRut", "medicoNombre", "fechaReceta") VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id',
    [
      randomUUID(),
      pacienteId,
      programaId,
      "FOLIO-HISTORICO",
      "12.345.678-5",
      "Prescriptor histórico",
      dia(-1),
    ],
  );
  await query(
    'INSERT INTO "DispensacionSolicitud" ("dispensacionId", "medicamentoId", solicitada, pendiente) VALUES ($1,$2,2,2)',
    [antigua, sinStock],
  );
  const historico = await inventarioAsistencial(
    primero,
    `pacientes?rut=${encodeURIComponent(pacienteRut)}`,
  );
  const h = historico.body.historial.find((h) => h.id === antigua);
  assert.equal(h.receta.id, null);
  assert.equal(h.receta.folio, "FOLIO-HISTORICO");
  assert.equal(h.solicitudes[0].prescrita, null);
  assert.equal(h.solicitudes[0].pendiente, 2);
  const paginaDispensacion = await fetchLocal(
    `/asistencial/dispensacion?rut=${encodeURIComponent(pacienteRut)}`,
    { headers: { cookie: primero } },
  );
  assert.equal(paginaDispensacion.status, 200);
  const html = await paginaDispensacion.text();
  assert.match(html, /Bandeja de pendientes/);
  assert.match(html, /FOLIO-HISTORICO/);
  console.log(
    "Asistencial: FEFO, saldos, correcciones, traslado, retiro en dos ubicaciones, contingencia y salida controlada verificados.",
  );
} finally {
  try {
    await query(
      'DELETE FROM "MovimientoStock" WHERE "loteId" = ANY($1::int[])',
      [loteIds],
    );
    await query(
      'DELETE FROM "CorreccionDispensacion" WHERE "detalleId" IN (SELECT id FROM "DispensacionDetalle" WHERE "loteId" = ANY($1::int[]))',
      [loteIds],
    );
    await query(
      'DELETE FROM "RetiroAsistencial" WHERE "loteId" = ANY($1::int[])',
      [loteIds],
    );
    if (remesaId) {
      await query('DELETE FROM "RemesaDetalle" WHERE "remesaId" = $1', [
        remesaId,
      ]);
      await query('DELETE FROM "Remesa" WHERE id = $1', [remesaId]);
    }
    if (pacienteId) {
      await query(
        'DELETE FROM "Dispensacion" WHERE "pacienteId" = $1 AND "pendienteId" IS NOT NULL',
        [pacienteId],
      );
      await query('DELETE FROM "Dispensacion" WHERE "pacienteId" = $1', [
        pacienteId,
      ]);
      await query(
        'DELETE FROM "RevisionControlAsistencial" WHERE "recetaId" IN (SELECT id FROM "RecetaAsistencial" WHERE "pacienteId"=$1)',
        [pacienteId],
      );
      await query('DELETE FROM "RecetaAsistencial" WHERE "pacienteId" = $1', [
        pacienteId,
      ]);
      await query('DELETE FROM "Paciente" WHERE id = $1', [pacienteId]);
    }
    if (programaId)
      await query('DELETE FROM "ProgramaSalud" WHERE id = $1', [programaId]);
    await query(
      'DELETE FROM "CasoCuarentena" WHERE "stockId" IN (SELECT id FROM "Stock" WHERE "loteId" = ANY($1::int[]))',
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
    if (destinoId)
      await query('DELETE FROM "UbicacionInventario" WHERE id=$1', [destinoId]);
    if (rolId) {
      await query('DELETE FROM "Usuario" WHERE "rolId" = $1', [rolId]);
      await query('DELETE FROM "Rol" WHERE id = $1', [rolId]);
    }
  } finally {
    await db.end();
  }
}
