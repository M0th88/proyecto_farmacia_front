import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import {
  chmod,
  mkdir,
  mkdtemp,
  readFile,
  rename,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import { pipeline } from "node:stream/promises";
import { pathToFileURL } from "node:url";

const farmacias = ["privada", "asistencial"];
const hora = 60 * 60 * 1000;
export const origen = (farmacia) =>
  process.env[`DATABASE_URL_${farmacia.toUpperCase()}`];

function pgEnv(connectionString) {
  const url = new URL(connectionString);
  if (!["postgresql:", "postgres:"].includes(url.protocol))
    throw new Error("URL PostgreSQL inválida.");
  return {
    PGHOST: url.hostname.replace(/^\[|\]$/g, ""),
    PGPORT: url.port || "5432",
    PGUSER: decodeURIComponent(url.username),
    PGPASSWORD: decodeURIComponent(url.password),
    PGDATABASE: decodeURIComponent(url.pathname.slice(1)),
    PGSSLMODE: url.searchParams.get("sslmode") ?? "prefer",
    PGCONNECT_TIMEOUT: "10",
  };
}

async function ejecutar(command, args, { env = {}, leer, escribir } = {}) {
  const proc = spawn(command, args, {
    env: { ...process.env, ...env },
    windowsHide: true,
    stdio: [leer ? "pipe" : "ignore", escribir ? "pipe" : "ignore", "ignore"],
  });
  await Promise.all([
    new Promise((ok, fail) => {
      proc.once("error", () =>
        fail(new Error(`No se pudo iniciar ${command}.`)),
      );
      proc.once("close", (code) =>
        code === 0
          ? ok()
          : fail(new Error(`${command} terminó con código ${code}.`)),
      );
    }),
    leer ? pipeline(createReadStream(leer), proc.stdin) : undefined,
    escribir
      ? pipeline(
          proc.stdout,
          createWriteStream(escribir, { flags: "wx", mode: 0o600 }),
        )
      : undefined,
  ]).catch((error) => {
    proc.kill();
    throw error;
  });
}

async function postgres(command, args, connectionString, io) {
  const env = pgEnv(connectionString);
  const container = process.env.BACKUP_PG_TOOL_CONTAINER;
  if (!container) return ejecutar(command, args, { ...io, env });
  const temporal = await mkdtemp(join(tmpdir(), "farmacia-pg-"));
  try {
    const envFile = join(temporal, "pg.env");
    const lineas = Object.entries(env).map(([k, v]) => {
      if (/[\r\n]/.test(v))
        throw new Error(
          "La configuración PostgreSQL contiene un salto de línea.",
        );
      return `${k}=${v}`;
    });
    await writeFile(envFile, lineas.join("\n"), { mode: 0o600 });
    return await ejecutar(
      "docker",
      ["exec", "-i", "--env-file", envFile, container, command, ...args],
      io,
    );
  } finally {
    await rm(temporal, { recursive: true, force: true });
  }
}

export async function checksum(archivo) {
  const hash = createHash("sha256");
  for await (const parte of createReadStream(archivo)) hash.update(parte);
  return hash.digest("hex");
}

export async function respaldar(
  farmacia,
  connectionString,
  carpeta,
  copiaS3 = process.env.BACKUP_S3_URI,
) {
  if (!farmacias.includes(farmacia) || !connectionString)
    throw new Error("Configura la base de origen.");
  const nombreDb = pgEnv(connectionString).PGDATABASE;
  if (!new RegExp(`^farmacia_${farmacia}(?:_[a-z0-9_]+)?$`).test(nombreDb))
    throw new Error("El origen no coincide con la farmacia elegida.");
  const dir = resolve(carpeta, farmacia);
  await mkdir(dir, { recursive: true, mode: 0o700 });
  if (process.platform !== "win32") await chmod(dir, 0o700);
  const inicio = new Date().toISOString();
  const nombre = `${farmacia}-${inicio.replaceAll(":", "-").replace(".", "-")}.dump`;
  const destino = join(dir, nombre);
  const parcial = `${destino}.tmp`;
  try {
    await postgres(
      "pg_dump",
      ["--format=custom", "--no-password"],
      connectionString,
      { escribir: parcial },
    );
    await postgres("pg_restore", ["--list"], connectionString, {
      leer: parcial,
    });
    const metadata = {
      farmacia,
      base: nombreDb,
      archivo: nombre,
      inicio,
      terminadoEn: new Date().toISOString(),
      bytes: (await stat(parcial)).size,
      sha256: await checksum(parcial),
      externo: Boolean(copiaS3),
    };
    await rename(parcial, destino);
    await writeFile(`${destino}.json`, JSON.stringify(metadata), {
      mode: 0o600,
      flag: "wx",
    });
    if (copiaS3) {
      if (!/^s3:\/\/[a-z0-9][a-z0-9.-]+(?:\/[^\s]*)?$/.test(copiaS3))
        throw new Error("BACKUP_S3_URI debe ser un destino S3.");
      const prefijo = `${copiaS3.replace(/\/+$/, "")}/${farmacia}`;
      await ejecutar("aws", [
        "s3",
        "cp",
        destino,
        `${prefijo}/${nombre}`,
        "--only-show-errors",
      ]);
      await ejecutar("aws", [
        "s3",
        "cp",
        `${destino}.json`,
        `${prefijo}/${nombre}.json`,
        "--only-show-errors",
      ]);
    }
    const marca = `${destino}.ultimo`;
    await writeFile(marca, JSON.stringify(metadata), {
      mode: 0o600,
      flag: "wx",
    });
    await rename(marca, join(dir, "ultimo.json"));
    return destino;
  } finally {
    await rm(parcial, { force: true });
  }
}

export async function restaurar(farmacia, archivo, destino, source) {
  if (!farmacias.includes(farmacia) || !archivo || !destino)
    throw new Error("Indica farmacia, archivo y destino de restauración.");
  const db = pgEnv(destino).PGDATABASE;
  if (!new RegExp(`^farmacia_${farmacia}_restauracion_[a-z0-9_]+$`).test(db))
    throw new Error(
      "El destino debe ser una base aislada de restauración para esa farmacia.",
    );
  if (source && pgEnv(source).PGDATABASE === db)
    throw new Error("El destino coincide con la base de origen.");
  const meta = JSON.parse(await readFile(`${archivo}.json`, "utf8"));
  if (
    meta.farmacia !== farmacia ||
    meta.archivo !== basename(archivo) ||
    meta.bytes !== (await stat(archivo)).size ||
    meta.sha256 !== (await checksum(archivo))
  )
    throw new Error("El archivo no coincide con el manifiesto del respaldo.");
  // El destino se crea vacío previamente. La restauración no borra objetos existentes.
  await postgres(
    "pg_restore",
    [
      "--exit-on-error",
      "--single-transaction",
      "--no-owner",
      "--no-privileges",
      "--no-password",
      "-d",
      db,
    ],
    destino,
    { leer: archivo },
  );
}

async function alertar(mensaje) {
  console.error(mensaje);
  if (process.env.BACKUP_ALERT_SNS_ARN)
    await ejecutar("aws", [
      "sns",
      "publish",
      "--topic-arn",
      process.env.BACKUP_ALERT_SNS_ARN,
      "--subject",
      "Respaldo farmacia",
      "--message",
      mensaje,
    ]).catch(() => console.error("Falló la entrega de la alerta a SNS."));
}

async function principal() {
  const [accion, farmacia, archivo] = process.argv.slice(2);
  const carpeta = process.env.BACKUP_DIR ?? ".backups";
  if (accion === "restaurar") {
    await restaurar(
      farmacia,
      archivo,
      process.env.RESTORE_DATABASE_URL,
      origen(farmacia),
    );
    console.log(`Restauración aislada de ${farmacia} completada.`);
    return;
  }
  if (!["respaldar", "verificar"].includes(accion))
    throw new Error("Usa respaldar, verificar o restaurar.");
  const resultados = await Promise.allSettled(
    farmacias.map(async (nombre) => {
      try {
        if (accion === "respaldar") {
          const copia = await respaldar(nombre, origen(nombre), carpeta);
          console.log(`Respaldo ${nombre}: ${basename(copia)}`);
          return;
        }
        const ultimo = JSON.parse(
          await readFile(join(carpeta, nombre, "ultimo.json"), "utf8"),
        );
        if (
          !Number.isFinite(Date.parse(ultimo.inicio)) ||
          Date.now() - Date.parse(ultimo.inicio) > hora ||
          (process.env.BACKUP_S3_URI && !ultimo.externo)
        )
          throw new Error("El último respaldo supera la meta de una hora.");
        if (
          (await checksum(join(carpeta, nombre, basename(ultimo.archivo)))) !==
          ultimo.sha256
        )
          throw new Error("El checksum del respaldo cambió.");
        console.log(`Respaldo vigente: ${nombre}`);
      } catch (error) {
        await alertar(`${nombre}: ${error.message}`);
        throw error;
      }
    }),
  );
  if (resultados.some((r) => r.status === "rejected")) process.exitCode = 1;
}

if (
  process.argv[1] &&
  pathToFileURL(resolve(process.argv[1])).href === import.meta.url
) {
  await principal().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
