import { branchScope, requireBranch } from "@/lib/private/branch-access";
import {
  clasificarControl,
  registrarMovimientoLibro,
} from "@/lib/private/controlados";
import {
  clasificacionControlSchema,
  movimientoLibroSchema,
} from "@/lib/types/controlados";
import { ruta } from "../_gestion";

export const POST = ruta(
  "controlados_firmar",
  movimientoLibroSchema,
  async (input, user) => {
    requireBranch(branchScope(user), input.sucursalId);
    const registro = await registrarMovimientoLibro(input, user.id);
    return Response.json({ id: registro.id, saldo: registro.saldo });
  },
);

export const PATCH = ruta(
  "controlados_firmar",
  clasificacionControlSchema,
  async (input, user) => {
    requireBranch(branchScope(user));
    await clasificarControl(input, user.id);
    return Response.json({ success: true });
  },
);
