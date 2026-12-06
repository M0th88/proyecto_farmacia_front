import { createHash } from "node:crypto";
import { z } from "zod";
import type { Pharmacy } from "@/lib/auth/pharmacies";
import { idRegistro } from "@/lib/types/auditoria";
import { columnasContingencia } from "@/lib/types/contingencia";
import { saleSchema } from "@/lib/types/fefo";
import { dispensacionSchema } from "@/lib/validation/dispensacion";

export class ErrorContingencia extends Error {}

function separar(linea: string) {
  const campos: string[] = [];
  const campo = /(?:"((?:[^"]|"")*)"|([^";]*))(;|$)/gy;
  let pos = 0;
  do {
    const match = campo.exec(linea);
    if (!match)
      throw new ErrorContingencia(
        "Revisa las comillas y el separador punto y coma del archivo.",
      );
    campos.push((match[1]?.replaceAll('""', '"') ?? match[2]).trim());
    pos = campo.lastIndex;
    if (match[3] === "") break;
  } while (pos <= linea.length);
  return campos;
}

const entero = z.coerce.number().pipe(idRegistro);
const comunes = z.object({
  folio: z
    .string()
    .toUpperCase()
    .regex(/^[A-Z0-9][A-Z0-9/_-]{2,39}$/),
  fecha_hora: z.iso.datetime({ offset: true }),
  medicamento_id: entero,
  ubicacion_id: entero,
  lote: z.string().min(1).max(100),
  cantidad: z.coerce.number().int().min(1).max(10000),
  operacion_existente: z.union([z.literal(""), entero]),
});
const privada = comunes.extend({ sucursal_id: entero });

type Fila = z.infer<typeof comunes> & {
  valores: Record<string, string>;
  sucursalId: number | null;
};
export type OperacionContingencia = {
  folio: string;
  clave: string;
  huella: string;
  claveOperacion: string;
  sucursalId: number | null;
  ocurridaEn: Date;
  operacionExistente: number | null;
  lotes: {
    medicamentoId: number;
    ubicacionId: number;
    numeroLote: string;
    cantidad: number;
  }[];
  venta?: Omit<z.output<typeof saleSchema>, "lotes">;
  entrega?: z.output<typeof dispensacionSchema>;
};

const numero = (s?: string) => (s ? Number(s.replace(",", ".")) : undefined);

export function leerPlanilla(farmacia: Pharmacy, texto: string) {
  if (texto.length > 150_000)
    throw new ErrorContingencia("Usa un archivo de hasta 150 KB.");
  const [primera, ...lineas] = texto
    .replace(/^\uFEFF/, "")
    .trimEnd()
    .split(/\r?\n/);
  const columnas = columnasContingencia[farmacia];
  const encabezado = separar(primera ?? "");
  if (encabezado.join(";") !== columnas.join(";"))
    throw new ErrorContingencia(
      "Usa el encabezado de la plantilla de esta farmacia.",
    );
  if (!lineas.length || lineas.length > 200)
    throw new ErrorContingencia("Incluye entre 1 y 200 líneas de productos.");
  const operaciones = new Map<string, Fila[]>();
  for (const [i, linea] of lineas.entries()) {
    const celdas = separar(linea);
    if (celdas.length !== columnas.length)
      throw new ErrorContingencia(
        `La fila ${i + 2} tiene un número incorrecto de columnas.`,
      );
    const valores = Object.fromEntries(
      columnas.map((nombre, n) => [nombre, celdas[n]]),
    );
    const parsed = (farmacia === "privada" ? privada : comunes).safeParse(
      valores,
    );
    if (!parsed.success)
      throw new ErrorContingencia(
        `Revisa ${String(parsed.error.issues[0].path[0])} en la fila ${i + 2}.`,
      );
    const sucursalId =
      "sucursal_id" in parsed.data ? Number(parsed.data.sucursal_id) : null;
    const clave = `${sucursalId ?? 0}:${parsed.data.folio}`;
    const fila = { ...parsed.data, sucursalId, valores };
    const otras = operaciones.get(clave) ?? [];
    otras.push(fila);
    operaciones.set(clave, otras);
  }
  if (operaciones.size > 30)
    throw new ErrorContingencia("Carga hasta 30 operaciones por archivo.");
  return [...operaciones].map(([clave, filas]) =>
    agrupar(farmacia, clave, filas),
  );
}

function agrupar(
  farmacia: Pharmacy,
  clave: string,
  filas: Fila[],
): OperacionContingencia {
  const primera = filas[0];
  const v = primera.valores;
  const distintos = new Set([
    "medicamento_id",
    "ubicacion_id",
    "lote",
    "cantidad",
  ]);
  if (
    filas.some((f) =>
      Object.keys(v).some(
        (campo) => !distintos.has(campo) && v[campo] !== f.valores[campo],
      ),
    )
  )
    throw new ErrorContingencia(
      `El folio ${primera.folio} contiene datos de operación distintos entre sus filas.`,
    );
  const cantidades = new Map<number, number>();
  const lotes = filas
    .map((f) => {
      cantidades.set(
        f.medicamento_id,
        (cantidades.get(f.medicamento_id) ?? 0) + f.cantidad,
      );
      return {
        medicamentoId: f.medicamento_id,
        ubicacionId: f.ubicacion_id,
        numeroLote: f.lote,
        cantidad: f.cantidad,
      };
    })
    .sort(
      (a, b) =>
        a.medicamentoId - b.medicamentoId ||
        a.ubicacionId - b.ubicacionId ||
        a.numeroLote.localeCompare(b.numeroLote, "es"),
    );
  const lugarLote = lotes.map((l) =>
    JSON.stringify([l.medicamentoId, l.ubicacionId, l.numeroLote]),
  );
  if (new Set(lugarLote).size !== lotes.length)
    throw new ErrorContingencia(
      `Suma las cantidades de un mismo lote y ubicación en el folio ${primera.folio}.`,
    );
  const items = [...cantidades]
    .sort(([a], [b]) => a - b)
    .map(([medicamentoId, cantidad]) => ({ medicamentoId, cantidad }));
  const hash = createHash("sha256")
    .update(`contingencia/v1/${farmacia}/${clave}`)
    .digest("hex");
  const claveOperacion = `${hash.slice(0, 8)}-${hash.slice(8, 12)}-4${hash.slice(13, 16)}-8${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
  const operacionExistente = primera.operacion_existente || null;
  const ocurridaEn = new Date(primera.fecha_hora);
  if (ocurridaEn > new Date())
    throw new ErrorContingencia(
      `El folio ${primera.folio} tiene una fecha futura.`,
    );
  const venta =
    farmacia === "privada"
      ? saleSchema.safeParse({
          claveOperacion,
          sucursalId: primera.sucursalId,
          items,
          totalEsperado: numero(v.total),
          descuento: numero(v.descuento),
          metodoPago: v.pago,
          recibido: numero(v.recibido),
          tipoOperacion: "VENTA",
          documento: { tipo: "BOLETA" },
          confirmacionFisica: true,
          motivoExcepcion: v.motivo_fefo,
          recetaIds: v.recetas
            ? v.recetas
                .split(",")
                .map(Number)
                .sort((a, b) => a - b)
            : [],
          lotes: lotes.map((l) => ({ ...l, stockId: 1 })),
        })
      : undefined;
  const entrega =
    farmacia === "asistencial"
      ? dispensacionSchema.safeParse({
          claveOperacion,
          items,
          pacienteRut: v.paciente_rut,
          programaId: Number(v.programa_id),
          receta: {
            fecha: v.receta_fecha,
            folio: v.receta_folio,
            medicoRut: v.medico_rut,
            medicoNombre: v.medico_nombre,
          },
          retira:
            v.retira_rut || v.retira_nombre || v.retira_parentesco
              ? {
                  rut: v.retira_rut,
                  nombre: v.retira_nombre,
                  parentesco: v.retira_parentesco,
                }
              : undefined,
        })
      : undefined;
  const error = venta?.error ?? entrega?.error;
  if (error)
    throw new ErrorContingencia(
      `Revisa ${error.issues[0].path.join(".")} en el folio ${primera.folio}. ${error.issues[0].message}`,
    );
  const comprobante = venta?.data;
  const pedido = comprobante && { ...comprobante, lotes: undefined };
  const huella = createHash("sha256")
    .update(
      JSON.stringify({
        version: 1,
        ocurridaEn,
        lotes,
        pedido,
        entrega: entrega?.data,
        operacionExistente,
      }),
    )
    .digest("hex");
  return {
    clave,
    folio: primera.folio,
    claveOperacion,
    sucursalId: primera.sucursalId,
    ocurridaEn,
    huella,
    lotes,
    operacionExistente,
    venta: pedido,
    entrega: entrega?.data,
  };
}
