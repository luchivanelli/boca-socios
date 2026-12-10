import { MESES_LARGO, NOMBRE_PENA } from "./constants";
import type { AltasBajasLocalidad, AltasBajasPorMes } from "./socios";

const AZUL: [number, number, number] = [11, 45, 107];
const AMARILLO: [number, number, number] = [255, 209, 0];
const CENTRADO = { halign: "center" } as const;

/** Suma varias listas por localidad en una sola (para el resumen anual). */
export function sumarPorLocalidad(listas: AltasBajasLocalidad[][]): AltasBajasLocalidad[] {
  const total = new Map<string, AltasBajasLocalidad>();
  for (const fila of listas.flat()) {
    const clave = fila.localidad.toLocaleLowerCase("es");
    const acumulado = total.get(clave) ?? { localidad: fila.localidad, altas: 0, bajas: 0 };
    acumulado.altas += fila.altas;
    acumulado.bajas += fila.bajas;
    total.set(clave, acumulado);
  }
  return [...total.values()].sort((a, b) => a.localidad.localeCompare(b.localidad, "es"));
}

/**
 * Texto del período: "Marzo 2026", "Enero, Marzo y Abril 2026", "Enero a Junio 2026"
 * (3 o más meses seguidos se muestran como rango) o "Año 2026" si están los 12 meses.
 */
export function describirPeriodo(anio: number, mesesElegidos: number[]) {
  const meses = [...new Set(mesesElegidos)].sort((a, b) => a - b);
  if (meses.length === 12) return `Año ${anio}`;

  // Agrupa en tramos de meses consecutivos.
  const tramos: number[][] = [];
  for (const m of meses) {
    const ultimo = tramos[tramos.length - 1];
    if (ultimo && ultimo[ultimo.length - 1] === m - 1) ultimo.push(m);
    else tramos.push([m]);
  }
  const partes = tramos.flatMap((t) =>
    t.length >= 3 ? [`${MESES_LARGO[t[0]]} a ${MESES_LARGO[t[t.length - 1]]}`] : t.map((m) => MESES_LARGO[m]),
  );
  const lista = partes.length > 1 ? `${partes.slice(0, -1).join(", ")} y ${partes[partes.length - 1]}` : partes[0];
  return `${lista} ${anio}`;
}

/**
 * Genera y descarga el PDF de altas y bajas por localidad de los meses elegidos (0 = enero).
 * Con un solo mes va una tabla; con varios, primero un resumen del período y después
 * el detalle de cada mes elegido que tuvo movimientos.
 * Carga jsPDF bajo demanda para no inflar el bundle inicial.
 */
export async function descargarPdfAltasBajas(anio: number, datos: AltasBajasPorMes, mesesElegidos: number[]) {
  const meses = [...new Set(mesesElegidos)].sort((a, b) => a - b);
  if (meses.length === 0) throw new Error("No se eligió ningún mes");
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([
    import("jspdf"),
    import("jspdf-autotable"),
  ]);

  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const ancho = doc.internal.pageSize.getWidth();
  const hoy = new Date();
  const fecha = hoy.toLocaleDateString("es-AR", { day: "2-digit", month: "2-digit", year: "numeric" });
  const periodo = describirPeriodo(anio, meses);

  // Encabezado
  doc.setFillColor(...AZUL);
  doc.rect(0, 0, ancho, 18, "F");
  doc.setFillColor(...AMARILLO);
  doc.rect(0, 18, ancho, 1.5, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(14);
  doc.setFont("helvetica", "bold");
  doc.text(NOMBRE_PENA, 10, 8);
  doc.setFontSize(10);
  doc.setFont("helvetica", "normal");
  doc.text(`Altas y bajas por localidad · ${periodo} · ${fecha}`, 10, 14);

  let y = 26;

  function tabla(titulo: string, filas: AltasBajasLocalidad[]) {
    // Si el título queda solo al pie de la hoja, pasa a la siguiente junto con su tabla.
    if (y > doc.internal.pageSize.getHeight() - 40) {
      doc.addPage();
      y = 16;
    }
    doc.setTextColor(...AZUL);
    doc.setFontSize(12);
    doc.setFont("helvetica", "bold");
    doc.text(titulo, 10, y);

    const totalAltas = filas.reduce((a, f) => a + f.altas, 0);
    const totalBajas = filas.reduce((a, f) => a + f.bajas, 0);

    autoTable(doc, {
      startY: y + 3,
      // columnStyles solo afecta al cuerpo: encabezado y total se centran celda por celda.
      head: [["Localidad", { content: "Altas", styles: CENTRADO }, { content: "Bajas", styles: CENTRADO }]],
      body:
        filas.length > 0
          ? filas.map((f) => [f.localidad, f.altas, f.bajas])
          : [[{ content: "Sin altas ni bajas en este período.", colSpan: 3, styles: { halign: "center", textColor: [100, 116, 139] } }]],
      foot:
        filas.length > 0
          ? [["Total", { content: totalAltas, styles: CENTRADO }, { content: totalBajas, styles: CENTRADO }]]
          : undefined,
      styles: { font: "helvetica", fontSize: 10, cellPadding: 2, textColor: [15, 23, 42] },
      headStyles: { fillColor: AZUL, textColor: AMARILLO, fontStyle: "bold" },
      footStyles: { fillColor: [226, 232, 240], textColor: [15, 23, 42], fontStyle: "bold" },
      alternateRowStyles: { fillColor: [243, 245, 250] },
      columnStyles: {
        1: { halign: "center", cellWidth: 25 },
        2: { halign: "center", cellWidth: 25 },
      },
      margin: { left: 10, right: 10, bottom: 14 },
    });
    // @ts-expect-error lastAutoTable lo agrega jspdf-autotable al documento.
    y = (doc.lastAutoTable.finalY as number) + 10;
  }

  if (meses.length === 1) {
    tabla(MESES_LARGO[meses[0]], datos.porLocalidad[meses[0]]);
  } else {
    tabla(
      meses.length === 12 ? `Resumen ${anio}` : "Resumen del período",
      sumarPorLocalidad(meses.map((m) => datos.porLocalidad[m])),
    );
    for (const m of meses) {
      if (datos.porLocalidad[m].length > 0) tabla(MESES_LARGO[m], datos.porLocalidad[m]);
    }
  }

  // Número de página en todas las hojas.
  const paginas = doc.getNumberOfPages();
  for (let p = 1; p <= paginas; p++) {
    doc.setPage(p);
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(`Página ${p} de ${paginas}`, ancho - 10, doc.internal.pageSize.getHeight() - 6, { align: "right" });
  }

  const nombreMes =
    meses.length === 12 ? "anual" : meses.map((m) => String(m + 1).padStart(2, "0")).join("-");
  doc.save(`altas-bajas-${anio}-${nombreMes}.pdf`);
}
