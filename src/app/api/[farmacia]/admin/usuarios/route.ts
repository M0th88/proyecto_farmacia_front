import bcrypt from "bcrypt";
import { z } from "zod";
import { registrarEvento } from "@/lib/auditoria/eventos";
import {
  confirmDeletion,
  deleteRecordSchema,
} from "@/lib/auth/confirm-deletion";
import {
  changedIdentity,
  identityExistsInOtherPharmacy,
  isReservedIdentity,
} from "@/lib/auth/identity";
import { pharmacyRoute } from "@/lib/auth/pharmacy-route";
import { prismaPrivada } from "@/lib/db/prisma-privada";
import { noAdmin, pharmacyAdmin } from "@/lib/private/admin";
import {
  listUsersPage,
  serializeUser,
  userListSchema,
  userSelect,
} from "@/lib/private/users";
import {
  userCreateProfileSchema,
  userProfileSchema,
} from "@/lib/types/usuarios-y-roles";

const createSchema = userCreateProfileSchema.extend({
  apellido: userProfileSchema.shape.apellido.default(""),
  telefono: userProfileSchema.shape.telefono.default(""),
  activo: userProfileSchema.shape.activo.default(true),
});
const updateSchema = userProfileSchema
  .partial()
  .extend({ id: z.number().int().positive() })
  .refine((data) => Object.keys(data).some((key) => key !== "id"));

export const GET = pharmacyRoute(async (request, pharmacy, db) => {
  if (!(await pharmacyAdmin(pharmacy))) return noAdmin();
  const params = new URL(request.url).searchParams;
  try {
    if (params.get("sucursales") === "1")
      return Response.json(
        pharmacy === "privada"
          ? await prismaPrivada.sucursal.findMany({
              where: { activa: true },
              orderBy: { nombre: "asc" },
              select: { id: true, nombre: true },
            })
          : [],
      );
    // El panel original sigue recibiendo el array completo sin parámetros.
    if (!params.has("page"))
      return Response.json(
        (
          await db.usuario.findMany({
            orderBy: [{ nombre: "asc" }, { id: "asc" }],
            select: userSelect,
          })
        ).map(serializeUser),
        { headers: { "Cache-Control": "no-store" } },
      );
    const parsed = userListSchema.safeParse(Object.fromEntries(params));
    if (!parsed.success)
      return Response.json(
        { error: "Parámetros de búsqueda inválidos." },
        { status: 400 },
      );
    return Response.json(
      await listUsersPage(
        {
          ...parsed.data,
          sinSucursal:
            pharmacy === "privada" ? parsed.data.sinSucursal : undefined,
        },
        db,
      ),
      {
        headers: { "Cache-Control": "no-store" },
      },
    );
  } catch {
    return Response.json(
      { error: "No se pudieron cargar los usuarios." },
      { status: 503 },
    );
  }
});

export const POST = pharmacyRoute(async (request, pharmacy, db) => {
  const admin = await pharmacyAdmin(pharmacy);
  if (!admin) return noAdmin();
  const parsed = createSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success)
    return Response.json(
      {
        error:
          parsed.error.issues[0]?.message ?? "Revisa los datos del usuario.",
      },
      { status: 400 },
    );
  const { password, ...profile } = parsed.data;
  const role = await db.rol.findUnique({ where: { id: profile.rolId } });
  if (!role)
    return Response.json({ error: "El rol no existe." }, { status: 400 });
  if (pharmacy === "privada" && role.nombre !== "Administrador") {
    if (!profile.sucursalId)
      return Response.json(
        { error: "Selecciona la sucursal del trabajador." },
        { status: 400 },
      );
    if (
      !(await prismaPrivada.sucursal.findUnique({
        where: { id: profile.sucursalId, activa: true },
      }))
    )
      return Response.json(
        { error: "La sucursal no existe o está inactiva." },
        { status: 400 },
      );
  }
  try {
    if (
      isReservedIdentity(profile) ||
      (await identityExistsInOtherPharmacy(pharmacy, profile))
    )
      return Response.json(
        { error: "El correo o RUT pertenece a otra cuenta o farmacia." },
        { status: 409 },
      );
    const hash = await bcrypt.hash(password, 12);
    const created = await db.$transaction(async (tx) => {
      const creado = await tx.usuario.create({
        data: {
          ...profile,
          sucursalId:
            pharmacy === "privada" && role.nombre !== "Administrador"
              ? profile.sucursalId
              : null,
          apellido: profile.apellido || null,
          telefono: profile.telefono || null,
          email: profile.email.toLowerCase(),
          password: hash,
        },
        select: userSelect,
      });
      await registrarEvento(tx, pharmacy, admin.id, {
        accion: "CREAR",
        entidad: "USUARIO",
        entidadId: creado.id,
        sucursalId: creado.sucursalId,
        motivo: "ADMINISTRACION",
        datos: {
          rolActual: creado.rolId,
          activoActual: creado.activo,
          sucursalActual: creado.sucursalId,
        },
      });
      return creado;
    });
    return Response.json(serializeUser(created), { status: 201 });
  } catch {
    return Response.json(
      { error: "No se pudo crear el perfil. Comprueba RUT y correo únicos." },
      { status: 409 },
    );
  }
});

export const PATCH = pharmacyRoute(async (request, pharmacy, db) => {
  const admin = await pharmacyAdmin(pharmacy);
  if (!admin) return noAdmin();
  const parsed = updateSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success)
    return Response.json(
      {
        error:
          parsed.error.issues[0]?.message ?? "Datos del usuario inválidos.",
      },
      { status: 400 },
    );
  const { id, password, ...profile } = parsed.data;
  const target = await db.usuario.findUnique({
    where: { id },
    select: {
      id: true,
      email: true,
      rut: true,
      rolId: true,
      sucursalId: true,
      activo: true,
    },
  });
  if (!target)
    return Response.json({ error: "Perfil no encontrado." }, { status: 404 });
  if (
    id === admin.id &&
    (profile.activo === false ||
      (profile.rolId !== undefined && profile.rolId !== admin.rolId))
  )
    return Response.json(
      { error: "No puedes desactivar o quitar tu propio rol administrador." },
      { status: 400 },
    );
  const role = await db.rol.findUnique({
    where: { id: profile.rolId ?? target.rolId },
  });
  if (!role)
    return Response.json({ error: "El rol no existe." }, { status: 400 });
  const sucursalId =
    profile.sucursalId === undefined ? target.sucursalId : profile.sucursalId;
  if (pharmacy === "privada" && role.nombre !== "Administrador") {
    const conservaPendiente =
      profile.sucursalId === undefined &&
      profile.rolId === undefined &&
      profile.activo !== true;
    if (!sucursalId && !conservaPendiente)
      return Response.json(
        { error: "Selecciona la sucursal del trabajador." },
        { status: 400 },
      );
    if (
      sucursalId &&
      !(await prismaPrivada.sucursal.findUnique({
        where: {
          id: sucursalId,
          ...(profile.sucursalId !== undefined || profile.activo === true
            ? { activa: true }
            : {}),
        },
      }))
    )
      return Response.json(
        { error: "La sucursal no existe." },
        { status: 400 },
      );
  }
  try {
    const identity = changedIdentity(target, profile);
    if (
      isReservedIdentity(target) &&
      (id !== admin.id || identity.email || identity.rut)
    )
      return Response.json(
        {
          error:
            "La identidad de la cuenta superadministradora está protegida.",
        },
        { status: 403 },
      );
    if (
      isReservedIdentity(identity) ||
      (await identityExistsInOtherPharmacy(pharmacy, identity))
    )
      return Response.json(
        { error: "El correo o RUT pertenece a otra cuenta o farmacia." },
        { status: 409 },
      );
    const hash = password ? await bcrypt.hash(password, 12) : undefined;
    const updated = await db.$transaction(async (tx) => {
      const actualizado = await tx.usuario.update({
        where: target,
        select: userSelect,
        data: {
          ...profile,
          sucursalId:
            pharmacy === "privada" && role.nombre !== "Administrador"
              ? sucursalId
              : null,
          ...(profile.email !== undefined
            ? { email: profile.email.toLowerCase() }
            : {}),
          ...(profile.apellido !== undefined
            ? { apellido: profile.apellido || null }
            : {}),
          ...(profile.telefono !== undefined
            ? { telefono: profile.telefono || null }
            : {}),
          password: hash,
        },
      });
      await registrarEvento(tx, pharmacy, admin.id, {
        accion: "ACTUALIZAR",
        entidad: "USUARIO",
        entidadId: actualizado.id,
        sucursalId: actualizado.sucursalId ?? target.sucursalId,
        motivo: "ADMINISTRACION",
        datos: {
          rolAnterior: target.rolId,
          rolActual: actualizado.rolId,
          activoAnterior: target.activo,
          activoActual: actualizado.activo,
          sucursalAnterior: target.sucursalId,
          sucursalActual: actualizado.sucursalId,
        },
      });
      return actualizado;
    });
    return Response.json(serializeUser(updated));
  } catch {
    return Response.json(
      {
        error:
          "No se pudo actualizar el perfil. Comprueba RUT y correo únicos.",
      },
      { status: 409 },
    );
  }
});

export const DELETE = pharmacyRoute(async (request, pharmacy, db) => {
  const confirmation = await confirmDeletion(
    request,
    pharmacy,
    deleteRecordSchema,
  );
  if (confirmation.error) return confirmation.error;
  const { id } = confirmation.record;
  if (id === confirmation.adminId)
    return Response.json(
      { error: "No puedes eliminar tu propia cuenta." },
      { status: 400 },
    );
  const target = await db.usuario.findUnique({
    where: { id },
    select: {
      id: true,
      email: true,
      rut: true,
      sucursalId: true,
      rolId: true,
      activo: true,
    },
  });
  if (!target)
    return Response.json({ error: "Perfil no encontrado." }, { status: 404 });
  if (isReservedIdentity(target))
    return Response.json(
      {
        error: "La identidad de la cuenta superadministradora está protegida.",
      },
      { status: 403 },
    );
  try {
    await db.$transaction(async (tx) => {
      await tx.usuario.delete({ where: target });
      await registrarEvento(tx, pharmacy, confirmation.adminId, {
        accion: "ELIMINAR",
        entidad: "USUARIO",
        entidadId: target.id,
        sucursalId: target.sucursalId,
        motivo: "ADMINISTRACION",
        datos: {
          rolAnterior: target.rolId,
          activoAnterior: target.activo,
          sucursalAnterior: target.sucursalId,
        },
      });
    });
    return Response.json({ success: true });
  } catch {
    return Response.json(
      {
        error:
          "No se puede eliminar este usuario porque tiene registros relacionados.",
      },
      { status: 409 },
    );
  }
});
