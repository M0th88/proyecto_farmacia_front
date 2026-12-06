import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { cp, mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import pg from "pg";
import { respaldar, restaurar } from "./continuidad-postgres.mjs";

const token = randomBytes(5).toString("hex");
const container = `farmacia-restauracion-${token}`;
const clave = randomBytes(24).toString("hex");
const backupRoot = resolve(".backups");
await mkdir(backupRoot, { recursive: true, mode: 0o700 });
const temporal = await mkdtemp(join(backupRoot, "ensayo-"));

function cmd(nombre, args, env = {}) {
  const result = spawnSync(nombre, args, {
    encoding: "utf8",
    timeout: 120_000,
    windowsHide: true,
    env: { ...process.env, ...env },
  });
  assert.equal(
    result.status,
    0,
    `${args[0]}: ${result.error?.message ?? result.stderr}`,
  );
  return result.stdout.trim();
}

async function consulta(url, fn) {
  const client = new pg.Client({
    connectionString: url,
    connectionTimeoutMillis: 1200,
  });
  try {
    await client.connect();
    return await fn(client);
  } finally {
    await client.end();
  }
}

const env = (url) => ({
  DATABASE_ADMIN_URL_PRIVADA: url,
  DATABASE_ADMIN_URL_ASISTENCIAL: url,
});
const cli = resolve("node_modules/prisma/build/index.js");
function deploy(config, url) {
  return cmd(
    process.execPath,
    [cli, "migrate", "deploy", "--config", config],
    env(url),
  );
}

async function prefijo(farmacia, corte, extra, url) {
  const origen = resolve("prisma", farmacia, "migrations");
  const nombres = (await readdir(origen, { withFileTypes: true }))
    .filter((d) => d.isDirectory())
    .map((d) => d.name);
  const destino = join(temporal, `${farmacia}-${corte}-${extra.length}`);
  await mkdir(destino);
  await cp(
    join(origen, "migration_lock.toml"),
    join(destino, "migration_lock.toml"),
  );
  for (const n of nombres.filter((n) => n <= corte || extra.includes(n)))
    await cp(join(origen, n), join(destino, n), { recursive: true });
  const config = `${destino}.config.ts`;
  await writeFile(
    config,
    `import { defineConfig } from "prisma/config"; export default defineConfig({ schema: ${JSON.stringify(resolve("prisma", farmacia, "schema.prisma"))}, migrations: { path: ${JSON.stringify(destino)} }, datasource: { url: process.env.DATABASE_ADMIN_URL_PRIVADA } });`,
  );
  deploy(config, url);
}

let iniciado = false;
try {
  cmd(
    "docker",
    [
      "run",
      "--detach",
      "--rm",
      "--name",
      container,
      "--publish",
      "127.0.0.1::5432",
      "--env",
      "POSTGRES_PASSWORD",
      "postgres:16",
    ],
    { POSTGRES_PASSWORD: clave },
  );
  iniciado = true;
  const puerto = cmd("docker", ["port", container, "5432/tcp"])
    .split(":")
    .at(-1);
  const url = (db, dentro = false) =>
    `postgresql://postgres:${clave}@127.0.0.1:${dentro ? "5432" : puerto}/${db}`;
  const admin = url("postgres");
  let disponible = false;
  for (let i = 0; i < 30 && !disponible; i++) {
    disponible = await consulta(admin, async () => true).catch(() => false);
    if (!disponible) await new Promise((r) => setTimeout(r, 700));
  }
  assert.ok(disponible, "PostgreSQL aislado no respondió.");
  const crear = (nombre) =>
    consulta(admin, (db) => db.query(`CREATE DATABASE "${nombre}"`));
  const ventaAnterior = "95a3887e-d699-48cd-8f25-9d520d859024";
  for (const farmacia of ["privada", "asistencial"]) {
    const limpia = `farmacia_${farmacia}_limpia`;
    const historica = `farmacia_${farmacia}_historica`;
    await crear(limpia);
    deploy(`prisma.${farmacia}.config.ts`, url(limpia));
    await crear(historica);
    const antigua = url(historica);
    if (farmacia === "privada") {
      await prefijo(farmacia, "202611090001_pos_ventas", [], antigua);
      await consulta(antigua, async (db) => {
        await db.query(
          'ALTER TABLE "Medicamento" ADD COLUMN IF NOT EXISTS "codigoCatalogo" TEXT',
        );
        await db.query(
          'INSERT INTO "Medicamento" ("codigoCatalogo", nombre,"actualizadoEn") VALUES ($1,$2,NOW())',
          ["MED-015", "Paracetamol histórico"],
        );
      });
      await prefijo(
        farmacia,
        "202611110001_convenios_descuento",
        ["202611240001_documentos_pos"],
        antigua,
      );
      await consulta(antigua, async (db) => {
        await db.query(
          'INSERT INTO "Venta" ("metodoPago",total,"claveOperacion") VALUES ($1,$2,$3)',
          ["DEBITO", 2500, ventaAnterior],
        );
        await db.query(
          'INSERT INTO "ConvenioDescuento" (nombre,tipo,porcentaje) VALUES ($1,$2,$3)',
          ["Convenio histórico", "OTRO", 10],
        );
      });
    } else {
      await prefijo(
        farmacia,
        "202611270001_dispensacion_asistencial",
        [],
        antigua,
      );
      await consulta(antigua, (db) =>
        db.query(
          'INSERT INTO "Paciente" (rut,nombre,"actualizadoEn") VALUES ($1,$2,NOW())',
          ["12.345.678-5", "Paciente histórico ficticio"],
        ),
      );
    }
    deploy(`prisma.${farmacia}.config.ts`, antigua);
    await consulta(antigua, async (db) => {
      const {
        rows: [tablas],
      } = await db.query(
        `SELECT to_regclass('"CasoRam"') AS ram, to_regclass('"RegistroContingencia"') AS contingencia`,
      );
      assert.ok(tablas.ram && tablas.contingencia);
      if (farmacia === "privada") {
        assert.equal(
          (
            await db.query(
              'SELECT COUNT(*)::int AS n FROM "Medicamento" WHERE "codigoCatalogo"=$1',
              ["MED-015"],
            )
          ).rows[0].n,
          1,
        );
        assert.equal(
          (
            await db.query(
              'SELECT total::int FROM "Venta" WHERE "claveOperacion"=$1',
              [ventaAnterior],
            )
          ).rows[0].total,
          2500,
        );
        assert.equal(
          (
            await db.query(
              'SELECT COUNT(*)::int AS n FROM "ConvenioDescuento" WHERE nombre=$1',
              ["Convenio histórico"],
            )
          ).rows[0].n,
          1,
        );
      } else
        assert.equal(
          (
            await db.query('SELECT nombre FROM "Paciente" WHERE rut=$1', [
              "12.345.678-5",
            ])
          ).rows[0].nombre,
          "Paciente histórico ficticio",
        );
    });
    process.env[`DATABASE_URL_${farmacia.toUpperCase()}`] = antigua;
    console.log(
      `${farmacia}: migraciones en base vacía y sobre datos históricos verificadas.`,
    );
  }

  const { probarFlujos } = await import("./test-flujos-contingencia-ram.mjs");
  await probarFlujos();
  process.env.BACKUP_PG_TOOL_CONTAINER = container;
  const inicio = Date.now();
  for (const farmacia of ["privada", "asistencial"]) {
    const fuente = `farmacia_${farmacia}_historica`;
    const restauracion = `farmacia_${farmacia}_restauracion_${token}`;
    await crear(restauracion);
    const archivo = await respaldar(farmacia, url(fuente, true), temporal, "");
    await assert.rejects(
      restaurar(farmacia, archivo, url(fuente, true), url(fuente, true)),
      /destino/,
    );
    await restaurar(
      farmacia,
      archivo,
      url(restauracion, true),
      url(fuente, true),
    );
    const resumen = (dbUrl) =>
      consulta(
        dbUrl,
        async (db) =>
          (
            await db.query(`SELECT
      (SELECT count(*)::int FROM "_prisma_migrations") AS migraciones,
      (SELECT coalesce(sum(cantidad),0)::int FROM "Stock") AS stock,
      (SELECT md5(string_agg("ubicacionId" || ':' || "loteId" || ':' || cantidad || ':' || "cantidadBloqueada", ',' ORDER BY id)) FROM "Stock") AS stock_por_lote,
      (SELECT count(*)::int FROM "EventoAuditoria") AS eventos,
      (SELECT count(*)::int FROM "RegistroContingencia") AS operaciones,
      (SELECT count(*)::int FROM "CasoRam" WHERE estado='CERRADA') AS ram,
      (SELECT md5(string_agg(encode(contenido, 'hex'), ',' ORDER BY id)) FROM "AdjuntoPrivado") AS adjuntos`)
          ).rows[0],
      );
    const original = await resumen(url(fuente));
    assert.ok(
      original.stock &&
        original.eventos &&
        original.operaciones &&
        original.ram &&
        original.adjuntos,
    );
    assert.deepEqual(await resumen(url(restauracion)), original);
    await consulta(url(restauracion), (db) =>
      assert.rejects(db.query('DELETE FROM "EventoAuditoria"'), {
        code: "42501",
      }),
    );
    console.log(
      `${farmacia}: restauración verificada con stock por ubicación, operaciones, bitácora y adjuntos.`,
    );
  }
  console.log(
    `Restauración y verificación de ambas bases aisladas en ${Math.ceil((Date.now() - inicio) / 1000)} s.`,
  );
} finally {
  if (iniciado) cmd("docker", ["stop", container]);
  await rm(temporal, { recursive: true, force: true });
}
