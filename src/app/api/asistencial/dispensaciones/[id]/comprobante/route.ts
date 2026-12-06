import { comprobanteRetiro } from "@/lib/asistencial/comprobante-retiro";
import { comprobanteRetiroPdf } from "@/lib/asistencial/comprobante-retiro-pdf";
import { registrarEvento } from "@/lib/auditoria/eventos";
import { prismaAsistencial } from "@/lib/db/prisma-asistencial";
import { idRegistro } from "@/lib/types/auditoria";
import { usuarioAsistencial } from "../../../_auth";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await usuarioAsistencial("pos");
  if (auth.error) return auth.error;

  const id = idRegistro.safeParse(Number((await params).id));
  const headers = { "Cache-Control": "private, no-store" };
  if (!id.success)
    return Response.json(
      { error: "Comprobante no encontrado." },
      { status: 404, headers },
    );

  const retiro = await comprobanteRetiro(id.data);
  const pdf = retiro ? comprobanteRetiroPdf(retiro) : null;
  await registrarEvento(prismaAsistencial, "asistencial", auth.user.id, {
    accion: "DESCARGAR",
    entidad: "DISPENSACION",
    entidadId: id.data,
    motivo: "COMPROBANTE",
    resultado: retiro ? "PERMITIDO" : "NO_ENCONTRADO",
    datos: { formato: "pdf" },
  });
  if (!pdf)
    return Response.json(
      { error: "Comprobante no encontrado." },
      { status: 404, headers },
    );

  return new Response(pdf, {
    headers: {
      ...headers,
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="comprobante-retiro-${id.data}.pdf"`,
      "X-Content-Type-Options": "nosniff",
    },
  });
}
