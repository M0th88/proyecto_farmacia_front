import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { pharmacyRoute } from "@/lib/auth/pharmacy-route";
import { getPharmacyUser } from "@/lib/auth/session";
import { maxFotoPerfilBytes, tiposFotoPerfil } from "@/lib/types/foto-perfil";

const headers = { "Cache-Control": "private, no-store" };

export const GET = pharmacyRoute(async (_request, pharmacy, db) => {
  const user = await getPharmacyUser(pharmacy);
  if (!user) return new Response(null, { status: 401, headers });
  const profile = await db.usuario.findUnique({
    where: { id: user.id },
    select: { fotoPerfil: true },
  });
  if (!profile?.fotoPerfil) return new Response(null, { status: 404, headers });

  return new Response(new Uint8Array(profile.fotoPerfil), {
    headers: {
      ...headers,
      "Content-Type": "image/webp",
      "X-Content-Type-Options": "nosniff",
    },
  });
});

export const PUT = pharmacyRoute(async (request, pharmacy, db) => {
  const user = await getPharmacyUser(pharmacy);
  if (!user) return new Response(null, { status: 401, headers });
  if (
    !request.body ||
    !tiposFotoPerfil.includes(request.headers.get("Content-Type") ?? "")
  )
    return Response.json(
      { error: "Selecciona una foto JPG, PNG o WebP." },
      { status: 415, headers },
    );

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  let photo: Buffer;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > maxFotoPerfilBytes) {
        await reader.cancel();
        return Response.json(
          { error: "La foto debe pesar hasta 5 MB." },
          { status: 413, headers },
        );
      }
      chunks.push(value);
    }
    const image = sharp(Buffer.concat(chunks), {
      limitInputPixels: 24_000_000,
    });
    const { format } = await image.metadata();
    if (!format || !tiposFotoPerfil.includes(`image/${format}`))
      return Response.json(
        { error: "Selecciona una foto JPG, PNG o WebP." },
        { status: 415, headers },
      );
    photo = await image
      .autoOrient()
      .resize(320, 320, { fit: "cover", withoutEnlargement: true })
      .webp({ quality: 85 })
      .toBuffer();
  } catch {
    return Response.json(
      { error: "No se pudo procesar la foto. Prueba con otra imagen." },
      { status: 400, headers },
    );
  } finally {
    reader.releaseLock();
  }

  await db.usuario.update({
    where: { id: user.id },
    data: {
      fotoPerfil: new Uint8Array(photo),
      fotoPerfilVersion: randomUUID(),
    },
    select: { id: true },
  });
  return new Response(null, { status: 204, headers });
});

export const DELETE = pharmacyRoute(async (_request, pharmacy, db) => {
  const user = await getPharmacyUser(pharmacy);
  if (!user) return new Response(null, { status: 401, headers });
  await db.usuario.update({
    where: { id: user.id },
    data: { fotoPerfil: null, fotoPerfilVersion: null },
    select: { id: true },
  });
  return new Response(null, { status: 204, headers });
});
