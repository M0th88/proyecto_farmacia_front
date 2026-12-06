import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import type { comprobanteRetiro } from "./comprobante-retiro";

type Retiro = NonNullable<Awaited<ReturnType<typeof comprobanteRetiro>>>;

const fechaLocal = new Intl.DateTimeFormat("es-CL", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "America/Santiago",
});
const fechaReceta = new Intl.DateTimeFormat("es-CL", { timeZone: "UTC" });

export function comprobanteRetiroPdf(retiro: Retiro) {
  const doc = new jsPDF({ unit: "mm", format: "letter" });
  const ancho = doc.internal.pageSize.getWidth();
  const alto = doc.internal.pageSize.getHeight();
  const margen = 14;
  const titulo = retiro.huboEntrega
    ? "Comprobante de retiro"
    : "Constancia sin entrega";
  doc.setProperties({ title: `${titulo} #${retiro.id}` });
  doc.setFillColor("#b61924");
  doc.rect(0, 0, ancho, 4, "F");
  doc.setFont("helvetica", "bold").setFontSize(10).setTextColor("#b61924");
  doc.text("FARMACIA ASISTENCIAL", margen, 16);
  doc.setFontSize(19).setTextColor("#1f2228");
  doc.text(`${titulo} #${retiro.id}`, margen, 25);
  doc.setFont("helvetica", "normal").setFontSize(10);
  doc.text(fechaLocal.format(retiro.creadaEn), margen, 32);

  const ficha = [
    ["Paciente", `${retiro.paciente.nombre} · ${retiro.paciente.rut}`],
    ["Programa", retiro.programa.nombre],
    [
      "Receta",
      `${retiro.folioReceta || "Sin folio"} · ${fechaReceta.format(retiro.fechaReceta)}`,
    ],
    ["Profesional", retiro.medicoNombre],
  ];
  if (retiro.huboEntrega)
    ficha.push([
      "Retiró",
      retiro.retiraNombre
        ? `${retiro.retiraNombre} (${retiro.retiraParentesco ?? "tercero"})`
        : "Titular",
    ]);
  if (retiro.pendienteId)
    ficha.push(["Solicitud de origen", `#${retiro.pendienteId}`]);

  let y = 42;
  for (const [etiqueta, valor] of ficha) {
    doc.setFont("helvetica", "bold");
    doc.text(etiqueta, margen, y);
    doc.setFont("helvetica", "normal");
    const lineas: string[] = doc.splitTextToSize(
      valor,
      ancho - margen * 2 - 39,
    );
    doc.text(lineas, margen + 39, y);
    y += lineas.length * 4.2 + 2;
  }

  autoTable(doc, {
    startY: y + 3,
    margin: { left: margen, right: margen, top: 17, bottom: 17 },
    head: [["Medicamento", "Prescritas", "Solicitadas", "Entregadas", "Saldo"]],
    body: retiro.lineas.map((linea) => [
      [linea.nombre, linea.indicacion].filter(Boolean).join("\n"),
      linea.prescrita ?? "—",
      linea.solicitada ?? "—",
      linea.entregada,
      linea.pendiente ?? "—",
    ]),
    styles: { fontSize: 9, cellPadding: 2.5, overflow: "linebreak" },
    headStyles: { fillColor: "#b61924", textColor: 255 },
    columnStyles: {
      1: { cellWidth: 20, halign: "right" },
      2: { cellWidth: 23, halign: "right" },
      3: { cellWidth: 23, halign: "right" },
      4: { cellWidth: 17, halign: "right" },
    },
    rowPageBreak: "avoid",
    didDrawPage() {
      doc.setFont("helvetica", "normal").setFontSize(8).setTextColor("#4f5156");
      doc.text(
        "Documento interno no tributario. No reemplaza la receta.",
        margen,
        alto - 9,
      );
      doc.text(
        `Página ${doc.getCurrentPageInfo().pageNumber}`,
        ancho - margen,
        alto - 9,
        { align: "right" },
      );
    },
  });

  return new Uint8Array(doc.output("arraybuffer"));
}
