import { z } from "zod";
import type { Prisma } from "@/generated/asistencial/client";
import type { Prisma as PrismaPrivada } from "@/generated/privada/client";
import { registrarMovimientoAsistencial } from "@/lib/asistencial/movimientos";
import { registrarEvento } from "@/lib/auditoria/eventos";
import { pharmacyRoute } from "@/lib/auth/pharmacy-route";
import { getPharmacyUser } from "@/lib/auth/session";
import { panelDay } from "@/lib/dashboard-summary";
import { prismaPrivada } from "@/lib/db/prisma-privada";
import {
  DIAS_PROXIMO_VENCIMIENTO,
  etiquetaVencimiento,
} from "@/lib/etiqueta-vencimiento";
import { canOperate } from "@/lib/fefo";
import {
  BranchAccessError,
  branchAssignmentMessage,
  branchScope,
  requireBranch,
} from "@/lib/private/branch-access";
import {
  LibroError,
  registrarMovimientoStock,
} from "@/lib/private/controlados";
import {
  diaDb,
  fechaVencimientoAsistencial,
  stockDate,
  stockExpiry,
  vencioEnAsistencial,
} from "@/lib/private/stock-dates";
import { esFiscalizado } from "@/lib/types/controlados";
import { tiposCuarentena } from "@/lib/types/cuarentena";

const vistaSchema = z.enum([...tiposCuarentena, "SEGREGAR", "VENCIDOS"]);
const id = z.number().int().positive().max(2_147_483_647);
const motivo = z.string().trim().min(3).max(500);
const comando = z.discriminatedUnion("accion", [
  z.object({
    accion: z.literal("REGISTRAR"),
    stockId: id,
    tipo: z.enum(tiposCuarentena),
    cantidad: id,
    motivo,
  }),
  z.object({
    accion: z.literal("RESOLVER"),
    casoId: id,
    resolucion: z.enum(["LIBERADO", "RECHAZADO"]),
    motivo,
  }),
  z.object({
    accion: z.literal("RETIRAR_VENCIDO"),
    stockId: id,
    cantidad: id,
    motivo,
  }),
]);

const incluir = {
  lote: { include: { medicamento: { select: { nombre: true } } } },
  ubicacion: { select: { nombre: true } },
} as const;

const columnas = {
  producto: (sort: Prisma.SortOrder) => ({
    lote: { medicamento: { nombre: sort } },
  }),
  lote: (sort: Prisma.SortOrder) => ({ lote: { numeroLote: sort } }),
  ubicacion: (sort: Prisma.SortOrder) => ({ ubicacion: { nombre: sort } }),
  vencimiento: (sort: Prisma.SortOrder) => ({
    lote: { fechaVencimiento: sort },
  }),
  cantidad: (sort: Prisma.SortOrder) => ({ cantidad: sort }),
  cantidadBloqueada: (sort: Prisma.SortOrder) => ({ cantidadBloqueada: sort }),
} satisfies Record<
  string,
  (sort: Prisma.SortOrder) => Prisma.StockOrderByWithRelationInput
>;

const filtrosSegregar = z.object({
  pagina: z.coerce.number().int().min(0).max(10_000).default(0),
  buscar: z.string().trim().max(200).default(""),
  ordenar: z
    .enum([
      "producto",
      "lote",
      "ubicacion",
      "vencimiento",
      "cantidad",
      "cantidadBloqueada",
    ])
    .default("vencimiento"),
  direccion: z.enum(["asc", "desc"]).default("asc"),
  alerta: z
    .enum(["todos", "rojo", "amarillo", "verde", "gris"])
    .default("todos"),
});

function filtroSegregar(
  filtros: z.infer<typeof filtrosSegregar>,
  privada: boolean,
  hoy: string,
): PrismaPrivada.StockWhereInput {
  const { alerta, buscar } = filtros;
  const texto = { contains: buscar, mode: "insensitive" } as const;
  const fechaDb = privada ? stockExpiry : diaDb;
  const ayer = fechaDb(panelDay(hoy, -1));
  const limite = fechaDb(panelDay(hoy, DIAS_PROXIMO_VENCIMIENTO));
  const fechaVencimiento =
    alerta === "rojo"
      ? { lte: ayer }
      : alerta === "amarillo"
        ? { gt: ayer, lte: limite }
        : { gt: limite };
  return {
    cantidad: { gt: 0 },
    ...(buscar && {
      OR: [
        { lote: { medicamento: { nombre: texto } } },
        { lote: { numeroLote: texto } },
        { ubicacion: { nombre: texto } },
      ],
    }),
    ...(alerta === "gris"
      ? privada
        ? {
            lote: {
              OR: [
                { precisionVencimiento: { not: "DIA" } },
                { rotuloVencimiento: null },
                { rotuloVencimiento: "" },
              ],
            },
          }
        : { id: { in: [] } }
      : alerta !== "todos" && {
          lote: {
            fechaVencimiento,
            ...(privada && { precisionVencimiento: "DIA" }),
          },
        }),
  };
}

export const GET = pharmacyRoute(async (request, farmacia, db) => {
  const user = await getPharmacyUser(farmacia);
  if (!user || !canOperate(user, "inventario"))
    return Response.json(
      { error: "Sin acceso a inventario." },
      { status: user ? 403 : 401 },
    );
  const sucursalId = farmacia === "privada" ? branchScope(user) : undefined;
  if (sucursalId === 0)
    return new BranchAccessError(branchAssignmentMessage).toResponse();
  const ubicacionId =
    sucursalId === undefined
      ? undefined
      : {
          in: (
            await prismaPrivada.ubicacionInventario.findMany({
              where: { sucursalId },
              select: { id: true },
            })
          ).map(({ id }) => id),
        };
  const params = new URL(request.url).searchParams;
  const vista = vistaSchema.safeParse(params.get("vista"));
  if (!vista.success)
    return Response.json({ error: "Vista inválida." }, { status: 400 });

  const tipo =
    vista.data === "SANITARIA" || vista.data === "TRANSITORIA"
      ? vista.data
      : null;
  const filtros =
    vista.data === "SEGREGAR"
      ? filtrosSegregar.safeParse(Object.fromEntries(params))
      : null;
  if (filtros && !filtros.success)
    return Response.json({ error: "Revisa los filtros." }, { status: 400 });
  const tabla = filtros?.data;
  const hoy = stockDate(new Date());
  // pharmacyRoute uses the common schema for typing. Only the private client receives label fields.
  const where = {
    ...(tabla
      ? (filtroSegregar(
          tabla,
          farmacia === "privada",
          hoy,
        ) as Prisma.StockWhereInput)
      : { cantidad: { gt: 0 } }),
    ubicacionId,
  };
  const porPagina = 50;
  const [stocks, casos, totalRows] = await Promise.all([
    tipo
      ? []
      : db.stock.findMany({
          where,
          include: incluir,
          orderBy: [
            tabla
              ? columnas[tabla.ordenar](tabla.direccion)
              : columnas.vencimiento("asc"),
            { id: "asc" },
          ],
          ...(tabla && { skip: tabla.pagina * porPagina, take: porPagina }),
        }),
    tipo
      ? db.casoCuarentena.findMany({
          where: { tipo, ...(ubicacionId && { stock: { ubicacionId } }) },
          include: { stock: { include: incluir } },
          orderBy: { id: "desc" },
        })
      : [],
    tabla ? db.stock.count({ where }) : 0,
  ]);
  const lotes = [
    ...new Set(
      [...stocks, ...casos.map((caso) => caso.stock)].map(
        (stock) => stock.loteId,
      ),
    ),
  ];
  const privados =
    farmacia === "privada" && lotes.length
      ? await prismaPrivada.lote.findMany({
          where: { id: { in: lotes } },
          select: {
            id: true,
            precisionVencimiento: true,
            rotuloVencimiento: true,
          },
        })
      : [];
  const rotulos = new Map(privados.map((lote) => [lote.id, lote]));
  function existencia(stock: (typeof stocks)[number]) {
    const rotulo = rotulos.get(stock.loteId);
    return {
      id: stock.id,
      producto: stock.lote.medicamento.nombre,
      lote: stock.lote.numeroLote,
      cantidad: stock.cantidad,
      cantidadBloqueada: stock.cantidadBloqueada,
      ubicacion: stock.ubicacion.nombre,
      vencimiento:
        farmacia === "asistencial"
          ? fechaVencimientoAsistencial(stock.lote.fechaVencimiento)
          : rotulo?.precisionVencimiento === "DIA"
            ? stockDate(stock.lote.fechaVencimiento)
            : null,
      rotulo: rotulo?.rotuloVencimiento ?? null,
      vencimientoPorVerificar:
        rotulo?.precisionVencimiento === "DIA" && !rotulo.rotuloVencimiento,
    };
  }
  if (tabla)
    return Response.json(
      {
        data: stocks.map(existencia),
        totalRows,
        nextPage:
          (tabla.pagina + 1) * porPagina < totalRows ? tabla.pagina + 1 : null,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  return Response.json(
    {
      existencias: stocks
        .map(existencia)
        .filter(
          (stock) =>
            vista.data !== "VENCIDOS" ||
            etiquetaVencimiento(stock.vencimiento, hoy).color === "rojo",
        ),
      casos: casos.map(({ stock, ...caso }) => ({
        ...caso,
        existencia: existencia(stock),
      })),
      puedeResolver: canOperate(user, "inventario_liberar"),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
});

class ConflictoInventario extends Error {}

export const POST = pharmacyRoute(async (request, farmacia, db) => {
  const user = await getPharmacyUser(farmacia);
  if (!user || !canOperate(user, "inventario"))
    return Response.json(
      { error: "Sin acceso a inventario." },
      { status: user ? 403 : 401 },
    );
  const parsed = comando.safeParse(await request.json().catch(() => null));
  if (!parsed.success)
    return Response.json(
      {
        error:
          "Revisa la cantidad y escribe un motivo de al menos 3 caracteres.",
      },
      { status: 400 },
    );
  const input = parsed.data;
  const sucursalId = farmacia === "privada" ? branchScope(user) : undefined;
  if (input.accion === "RESOLVER" && !canOperate(user, "inventario_liberar"))
    return Response.json(
      { error: "No tienes permiso para resolver cuarentenas." },
      { status: 403 },
    );
  const puedeControlar = canOperate(user, "controlados_firmar");

  try {
    requireBranch(sucursalId);
    await db.$transaction(
      async (tx) => {
        async function comprobarControl(loteId: number) {
          if (farmacia !== "asistencial" || puedeControlar) return;
          const lote = await tx.lote.findUnique({
            where: { id: loteId },
            select: { medicamento: { select: { controlLegal: true } } },
          });
          if (lote && esFiscalizado(lote.medicamento.controlLegal))
            throw new ConflictoInventario(
              "El retiro físico requiere autorización de controlados.",
            );
        }
        async function comprobarUbicacion(id: number | undefined) {
          if (sucursalId === undefined) return;
          const filtro = { sucursalId };
          const ubicacion =
            id &&
            (await tx.ubicacionInventario.findFirst({
              where: { id, ...filtro },
              select: { id: true },
            }));
          requireBranch(sucursalId, ubicacion ? sucursalId : null);
        }
        if (input.accion === "REGISTRAR") {
          const stock = await tx.stock.findUnique({
            where: { id: input.stockId },
          });
          await comprobarUbicacion(stock?.ubicacionId);
          if (
            !stock ||
            stock.cantidad - stock.cantidadBloqueada < input.cantidad
          )
            throw new ConflictoInventario(
              "La cantidad supera el saldo sin bloquear.",
            );
          const actualizado = await tx.stock.updateMany({
            where: {
              id: stock.id,
              cantidad: { gte: stock.cantidadBloqueada + input.cantidad },
              cantidadBloqueada: stock.cantidadBloqueada,
            },
            data: { cantidadBloqueada: { increment: input.cantidad } },
          });
          if (!actualizado.count)
            throw new ConflictoInventario(
              "El saldo cambió. Actualiza e intenta nuevamente.",
            );
          const caso = await tx.casoCuarentena.create({
            data: {
              stockId: stock.id,
              tipo: input.tipo,
              cantidad: input.cantidad,
              motivo: input.motivo,
              registradoPor: user.id,
            },
          });
          const movimiento = {
            tipo: "AJUSTE" as const,
            loteId: stock.loteId,
            cantidad: 0,
            motivo: `Cuarentena ${input.tipo.toLowerCase()} #${caso.id} · ${caso.cantidad} unidades · ${input.motivo}`,
          };
          const contexto = {
            origen: "CUARENTENA" as const,
            usuarioId: user.id,
            ubicacionId: stock.ubicacionId,
          };
          if (farmacia === "asistencial")
            await registrarMovimientoAsistencial(tx, {
              ...movimiento,
              ...contexto,
            });
          else
            await tx.movimientoStock.create({
              data: { ...movimiento, ...contexto },
            });
          return;
        }

        if (input.accion === "RETIRAR_VENCIDO") {
          const stock = await tx.stock.findUnique({
            where: { id: input.stockId },
            include: { lote: true },
          });
          await comprobarUbicacion(stock?.ubicacionId);
          const hoy = stockDate(new Date());
          if (
            !stock ||
            !(farmacia === "asistencial"
              ? vencioEnAsistencial(stock.lote.fechaVencimiento, hoy)
              : stockDate(stock.lote.fechaVencimiento) < hoy) ||
            ("precisionVencimiento" in stock.lote &&
              (stock.lote.precisionVencimiento !== "DIA" ||
                !(
                  "rotuloVencimiento" in stock.lote &&
                  stock.lote.rotuloVencimiento
                )))
          )
            throw new ConflictoInventario(
              "La existencia no tiene un vencimiento confirmado anterior a hoy.",
            );
          await comprobarControl(stock.loteId);
          const actualizado = await tx.stock.updateMany({
            where: {
              id: stock.id,
              cantidad: { gte: stock.cantidadBloqueada + input.cantidad },
              cantidadBloqueada: stock.cantidadBloqueada,
              lote: { fechaVencimiento: stock.lote.fechaVencimiento },
            },
            data: { cantidad: { decrement: input.cantidad } },
          });
          if (!actualizado.count)
            throw new ConflictoInventario(
              "El saldo cambió o incluye unidades en cuarentena.",
            );
          const retiro = {
            tipo: "SALIDA",
            loteId: stock.loteId,
            cantidad: input.cantidad,
            motivo: input.motivo,
          } as const;
          if (farmacia === "privada")
            await registrarMovimientoStock(
              tx as unknown as PrismaPrivada.TransactionClient,
              {
                ...retiro,
                origen: "RETIRO_FISICO_VENCIDO",
                usuarioId: user.id,
                ubicacionId: stock.ubicacionId,
              },
            );
          else
            await registrarMovimientoAsistencial(tx, {
              ...retiro,
              origen: "RETIRO_VENCIDO",
              usuarioId: user.id,
              ubicacionId: stock.ubicacionId,
            });
          return;
        }

        const caso = await tx.casoCuarentena.findUnique({
          where: { id: input.casoId },
          include: {
            stock: {
              include: {
                lote: {
                  include: { medicamento: { select: { frioMinimo: true } } },
                },
              },
            },
          },
        });
        await comprobarUbicacion(caso?.stock.ubicacionId);
        if (!caso || caso.resueltoEn)
          throw new ConflictoInventario("El caso ya no está pendiente.");
        if (caso.incidenteFrioId)
          throw new ConflictoInventario(
            "Este caso se resuelve desde Cadena de frío.",
          );
        const rechazo = input.resolucion === "RECHAZADO";
        if (rechazo) await comprobarControl(caso.stock.loteId);
        if (
          !rechazo &&
          farmacia === "asistencial" &&
          (await tx.retiroAsistencial.findUnique({
            where: { loteId: caso.stock.loteId },
          }))
        )
          throw new ConflictoInventario(
            "El lote tiene una alerta de retiro vigente.",
          );
        if (
          !rechazo &&
          typeof caso.stock.lote.medicamento.frioMinimo === "number" &&
          (await tx.equipoFrio.findFirst({
            where: {
              ubicacionId: caso.stock.ubicacionId,
              incidentes: { some: { origen: "EQUIPO", resueltoEn: null } },
            },
            select: { id: true },
          }))
        )
          throw new ConflictoInventario(
            "Resuelve primero la excursión del equipo en Cadena de frío.",
          );
        const ahora = new Date();
        const vence = caso.stock.lote.fechaVencimiento;
        const vencido =
          farmacia === "asistencial"
            ? vencioEnAsistencial(vence, stockDate(ahora))
            : vence <= ahora;
        if (!rechazo && vencido)
          throw new ConflictoInventario(
            "El lote venció. Registra el retiro físico para cerrar el caso.",
          );
        if (
          !rechazo &&
          "precisionVencimiento" in caso.stock.lote &&
          (caso.stock.lote.precisionVencimiento !== "DIA" ||
            !(
              "rotuloVencimiento" in caso.stock.lote &&
              caso.stock.lote.rotuloVencimiento
            ))
        )
          throw new ConflictoInventario(
            "Confirma primero el vencimiento en Auditoría FEFO.",
          );
        const cerrado = await tx.casoCuarentena.updateMany({
          where: { id: caso.id, resueltoEn: null },
          data: {
            resolucion: input.resolucion,
            motivoResolucion: input.motivo,
            resueltoPor: user.id,
            resueltoEn: ahora,
          },
        });
        if (!cerrado.count)
          throw new ConflictoInventario("El caso ya fue resuelto.");
        const actualizado = await tx.stock.updateMany({
          where: {
            id: caso.stockId,
            cantidadBloqueada: { gte: caso.cantidad },
            ...(!rechazo && {
              lote: {
                fechaVencimiento:
                  farmacia === "asistencial"
                    ? { gte: diaDb(stockDate(new Date())) }
                    : { gt: new Date() },
                ...(farmacia === "asistencial" && { retiro: null }),
              },
            }),
          },
          data: {
            cantidadBloqueada: { decrement: caso.cantidad },
            ...(rechazo && { cantidad: { decrement: caso.cantidad } }),
          },
        });
        if (!actualizado.count)
          throw new ConflictoInventario(
            "El saldo o el vencimiento cambió. Actualiza el caso.",
          );
        const resolucion = {
          tipo: rechazo ? "SALIDA" : "AJUSTE",
          loteId: caso.stock.loteId,
          cantidad: rechazo ? caso.cantidad : 0,
          motivo: `${rechazo ? "Retiro físico" : "Liberación"} · Cuarentena #${caso.id} · ${caso.cantidad} unidades · ${input.motivo}`,
        } as const;
        if (farmacia === "privada")
          await registrarMovimientoStock(
            tx as unknown as PrismaPrivada.TransactionClient,
            {
              ...resolucion,
              origen: rechazo ? "RETIRO_CUARENTENA" : "LIBERACION_CUARENTENA",
              usuarioId: user.id,
              ubicacionId: caso.stock.ubicacionId,
            },
          );
        else
          await registrarMovimientoAsistencial(tx, {
            ...resolucion,
            origen: "CUARENTENA",
            usuarioId: user.id,
            ubicacionId: caso.stock.ubicacionId,
          });
        const sucursalCaso =
          farmacia === "privada"
            ? (
                await (
                  tx as unknown as PrismaPrivada.TransactionClient
                ).ubicacionInventario.findUnique({
                  where: { id: caso.stock.ubicacionId },
                  select: { sucursalId: true },
                })
              )?.sucursalId
            : undefined;
        await registrarEvento(tx, farmacia, user.id, {
          accion: "DECIDIR",
          entidad: "CUARENTENA",
          entidadId: caso.id,
          sucursalId: sucursalCaso,
          motivo: rechazo ? "RECHAZO" : "LIBERACION",
          datos: { cantidad: caso.cantidad },
        });
      },
      { isolationLevel: "Serializable" },
    );
    return Response.json({ ok: true });
  } catch (error) {
    if (error instanceof BranchAccessError) return error.toResponse();
    if (error instanceof ConflictoInventario || error instanceof LibroError)
      return Response.json({ error: error.message }, { status: 409 });
    console.error("Error al guardar el cambio de cuarentena");
    return Response.json(
      { error: "No se pudo guardar el cambio." },
      { status: 500 },
    );
  }
});
