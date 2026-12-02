import "server-only";
import { z } from "zod";
import { checkCredentials } from "./credentials";
import type { Pharmacy } from "./pharmacies";
import { getPharmacyUser } from "./session";

export const deleteRecordSchema = z.object({
  id: z.number().int().positive().max(2_147_483_647),
  password: z.string().min(1).max(72),
});

export async function confirmDeletion<
  T extends { id: number; password: string },
>(request: Request, pharmacy: Pharmacy, schema: z.ZodType<T>) {
  const user = await getPharmacyUser(pharmacy);
  if (!user)
    return {
      error: Response.json({ error: "Debes iniciar sesión." }, { status: 401 }),
    };
  if (user.rol.nombre !== "Administrador")
    return {
      error: Response.json(
        { error: "Solo el administrador puede eliminar registros." },
        { status: 403 },
      ),
    };

  const input = schema.safeParse(await request.json().catch(() => null));
  if (!input.success)
    return {
      error: Response.json(
        { error: "Indica el registro y tu contraseña actual." },
        { status: 400 },
      ),
    };
  const { password, ...record } = input.data;
  const verified = await checkCredentials(
    pharmacy,
    user.email,
    password,
    user.id,
  );
  if (!verified.userId || verified.userId !== user.id)
    return {
      error: Response.json(
        {
          error: verified.rateLimited
            ? verified.error
            : "No se pudo confirmar tu contraseña.",
        },
        { status: verified.rateLimited ? 429 : 403 },
      ),
    };

  return { record, adminId: user.id };
}
