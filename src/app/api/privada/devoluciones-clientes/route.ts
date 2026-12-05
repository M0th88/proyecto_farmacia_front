import { z } from "zod";
import { Prisma } from "@/generated/privada/client";
import { isTransactionConflict } from "@/lib/db/transaction-conflict";
import { canOperate } from "@/lib/fefo";
import { currentPrivateUser } from "@/lib/private/auth";
import { BranchAccessError } from "@/lib/private/branch-access";
import {
  consultarDevolucion,
  DevolucionClienteError,
  devolverCliente,
} from "@/lib/private/devoluciones-clientes";
import { devolucionClienteSchema } from "@/lib/types/devoluciones-clientes";

export async function GET(request: Request) {
  const user = await currentPrivateUser();
  if (!user)
    return Response.json({ error: "Debes iniciar sesión." }, { status: 401 });
  if (!canOperate(user, "ventas") && !canOperate(user, "devoluciones"))
    return Response.json(
      { error: "Sin permiso para consultar devoluciones." },
      { status: 403 },
    );
  const id = z.coerce
    .number()
    .int()
    .positive()
    .max(2_147_483_647)
    .safeParse(new URL(request.url).searchParams.get("ventaId"));
  if (!id.success)
    return Response.json(
      { error: "Indica una venta válida." },
      { status: 400 },
    );
  try {
    return Response.json(await consultarDevolucion(id.data, user), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function POST(request: Request) {
  const user = await currentPrivateUser();
  if (!user)
    return Response.json({ error: "Debes iniciar sesión." }, { status: 401 });
  if (!canOperate(user, "devoluciones"))
    return Response.json(
      { error: "Sin permiso para registrar devoluciones." },
      { status: 403 },
    );
  const parsed = devolucionClienteSchema.safeParse(
    await request.json().catch(() => null),
  );
  if (!parsed.success)
    return Response.json(
      { error: parsed.error.issues[0]?.message ?? "Revisa la devolución." },
      { status: 400 },
    );
  try {
    let intento = 0;
    for (;;) {
      try {
        const d = await devolverCliente(parsed.data, user);
        return Response.json(
          { id: d.id, monto: Number(d.monto) },
          { status: 201 },
        );
      } catch (e) {
        if (
          (isTransactionConflict(e) ||
            (e instanceof Prisma.PrismaClientKnownRequestError &&
              e.code === "P2002")) &&
          intento++ < 2
        )
          continue;
        throw e;
      }
    }
  } catch (e) {
    return errorResponse(e);
  }
}

function errorResponse(e: unknown) {
  if (e instanceof BranchAccessError) return e.toResponse();
  if (
    e instanceof DevolucionClienteError ||
    (e instanceof Error &&
      !("code" in e) &&
      /cantidad|ubicación|importe|bodega|vitrina/.test(e.message))
  )
    return Response.json({ error: e.message }, { status: 409 });
  if (
    isTransactionConflict(e) ||
    (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002")
  )
    return Response.json(
      {
        error:
          "Otro usuario modificó los datos. Reintenta la misma devolución.",
      },
      { status: 409 },
    );
  console.error("Devolución cliente:", e);
  return Response.json(
    {
      error:
        "No se pudo registrar la devolución. Reintenta la misma operación.",
    },
    { status: 503 },
  );
}
