"use client";

import { useRef, useState } from "react";
import { FileDown, MapPin, TrendingDown, TrendingUp, X } from "lucide-react";
import { MESES, MESES_LARGO } from "@/lib/constants";
import type { AltasBajasPorMes } from "@/lib/socios";

type Props = {
  anio: number;
  datos: AltasBajasPorMes;
};

function plural(n: number, singular: string, plural: string) {
  return `${n} ${n === 1 ? singular : plural}`;
}

/** Recuento mensual de altas y bajas del año seleccionado, con detalle por localidad y PDF. */
export function AltasBajas({ anio, datos }: Props) {
  const totalAltas = datos.altas.reduce((a, b) => a + b, 0);
  const totalBajas = datos.bajas.reduce((a, b) => a + b, 0);
  const mesActual = new Date().getMonth();
  const esAnioActual = anio === new Date().getFullYear();

  const dialogoDetalle = useRef<HTMLDialogElement>(null);
  const dialogoPdf = useRef<HTMLDialogElement>(null);
  const [mesDetalle, setMesDetalle] = useState<number | null>(null);
  // Meses que se pueden elegir: en el año en curso, solo hasta el mes actual.
  const mesesDisponibles = MESES.map((_, i) => i).filter((i) => !esAnioActual || i <= mesActual);
  const [mesesPdf, setMesesPdf] = useState<number[]>([esAnioActual ? mesActual : 11]);
  const [generando, setGenerando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function verMes(i: number) {
    setMesDetalle(i);
    dialogoDetalle.current?.showModal();
  }

  function abrirPdf(mesInicial?: number) {
    if (mesInicial !== undefined) setMesesPdf([mesInicial]);
    setError(null);
    dialogoDetalle.current?.close();
    dialogoPdf.current?.showModal();
  }

  function alternarMes(i: number) {
    setMesesPdf((actuales) =>
      actuales.includes(i) ? actuales.filter((m) => m !== i) : [...actuales, i].sort((a, b) => a - b),
    );
  }

  async function descargar() {
    if (mesesPdf.length === 0) return;
    setGenerando(true);
    setError(null);
    try {
      const { descargarPdfAltasBajas } = await import("@/lib/pdfAltasBajas");
      await descargarPdfAltasBajas(anio, datos, mesesPdf);
      dialogoPdf.current?.close();
    } catch (e) {
      console.error(e);
      setError("No se pudo generar el PDF. Probá de nuevo.");
    } finally {
      setGenerando(false);
    }
  }

  const detalle = mesDetalle === null ? [] : datos.porLocalidad[mesDetalle];
  const movimientosPdf = mesesPdf.reduce((a, m) => a + datos.altas[m] + datos.bajas[m], 0);
  const todosElegidos = mesesDisponibles.every((m) => mesesPdf.includes(m));

  return (
    <section className="rounded-lg border border-slate-200 bg-white p-3 shadow-sm">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-bold text-boca-azul">Altas y bajas {anio}</h2>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
            <span className="inline-flex items-center gap-1 font-semibold text-green-700">
              <TrendingUp className="h-3.5 w-3.5" aria-hidden /> {plural(totalAltas, "alta", "altas")}
            </span>
            <span className="inline-flex items-center gap-1 font-semibold text-red-700">
              <TrendingDown className="h-3.5 w-3.5" aria-hidden /> {plural(totalBajas, "baja", "bajas")}
            </span>
          </p>
          <button
            type="button"
            onClick={() => abrirPdf()}
            className="inline-flex items-center gap-1 rounded-md border border-boca-azul bg-white px-2 py-1 text-xs font-semibold text-boca-azul shadow-sm transition hover:bg-boca-azul hover:text-boca-amarillo"
          >
            <FileDown className="h-3.5 w-3.5" aria-hidden />
            PDF
          </button>
        </div>
      </div>

      <div className="grid grid-cols-6 gap-1 md:grid-cols-12">
        {MESES.map((mes, i) => {
          const altas = datos.altas[i];
          const bajas = datos.bajas[i];
          const futuro = esAnioActual && i > mesActual;
          return (
            <button
              key={mes}
              type="button"
              disabled={futuro}
              onClick={() => verMes(i)}
              title={futuro ? undefined : `Ver detalle de ${MESES_LARGO[i]}`}
              className={`rounded-md border px-1 py-1.5 text-center transition ${
                futuro
                  ? "cursor-default border-dashed border-slate-200 text-slate-300"
                  : "border-slate-200 hover:border-boca-azul hover:bg-boca-azul/5 focus:outline-none focus:ring-2 focus:ring-boca-amarillo"
              }`}
            >
              <span className="block text-[10px] font-semibold uppercase text-slate-500">{mes}</span>
              <span className={`block text-sm font-bold ${altas > 0 && !futuro ? "text-green-700" : "text-slate-300"}`}>
                +{altas}
              </span>
              <span className={`block text-sm font-bold ${bajas > 0 && !futuro ? "text-red-700" : "text-slate-300"}`}>
                −{bajas}
              </span>
            </button>
          );
        })}
      </div>
      <p className="mt-2 text-[11px] text-slate-500">
        Se cuentan las fechas de alta y de baja cargadas en la ficha de cada socio. Tocá un mes para ver el
        detalle por localidad.
      </p>

      {/* Detalle del mes por localidad */}
      <dialog
        ref={dialogoDetalle}
        onClick={(e) => {
          if (e.target === dialogoDetalle.current) dialogoDetalle.current?.close();
        }}
        className="m-auto w-[calc(100%-2rem)] max-w-md rounded-lg border border-slate-200 bg-white p-0 shadow-xl backdrop:bg-boca-azul-oscuro/60"
      >
        {mesDetalle !== null && (
          <div className="flex max-h-[85vh] flex-col">
            <Cabecera
              titulo={`${MESES_LARGO[mesDetalle]} ${anio}`}
              onCerrar={() => dialogoDetalle.current?.close()}
            />
            <div className="overflow-y-auto px-4 py-3">
              <p className="mb-3 text-sm text-slate-600">
                <span className="font-semibold text-green-700">{plural(datos.altas[mesDetalle], "alta", "altas")}</span>
                {" · "}
                <span className="font-semibold text-red-700">{plural(datos.bajas[mesDetalle], "baja", "bajas")}</span>
              </p>
              {detalle.length === 0 ? (
                <p className="py-4 text-center text-sm text-slate-500">No hubo altas ni bajas este mes.</p>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {detalle.map((d) => (
                    <li key={d.localidad} className="flex items-center justify-between gap-3 py-2 text-sm">
                      <span className="flex min-w-0 items-center gap-1.5 font-medium text-slate-800">
                        <MapPin className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden />
                        <span className="truncate">{d.localidad}</span>
                      </span>
                      <span className="shrink-0 text-xs">
                        <span className={d.altas > 0 ? "font-semibold text-green-700" : "text-slate-400"}>
                          {plural(d.altas, "alta", "altas")}
                        </span>
                        {", "}
                        <span className={d.bajas > 0 ? "font-semibold text-red-700" : "text-slate-400"}>
                          {plural(d.bajas, "baja", "bajas")}
                        </span>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className="flex flex-col-reverse gap-2 border-t border-slate-200 px-4 py-3 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => dialogoDetalle.current?.close()}
                className="rounded-md border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cerrar
              </button>
              <button
                type="button"
                onClick={() => abrirPdf(mesDetalle)}
                className="inline-flex items-center justify-center gap-1.5 rounded-md bg-boca-azul px-4 py-2 text-sm font-semibold text-boca-amarillo shadow transition hover:bg-boca-azul-claro"
              >
                <FileDown className="h-4 w-4" aria-hidden />
                Descargar PDF
              </button>
            </div>
          </div>
        )}
      </dialog>

      {/* Descarga del PDF */}
      <dialog
        ref={dialogoPdf}
        onClick={(e) => {
          if (e.target === dialogoPdf.current) dialogoPdf.current?.close();
        }}
        className="m-auto w-[calc(100%-2rem)] max-w-md rounded-lg border border-slate-200 bg-white p-0 shadow-xl backdrop:bg-boca-azul-oscuro/60"
      >
        <form
          method="dialog"
          onSubmit={(e) => {
            e.preventDefault();
            descargar();
          }}
          className="flex flex-col"
        >
          <Cabecera titulo="Altas y bajas a PDF" onCerrar={() => dialogoPdf.current?.close()} />
          <div className="space-y-3 px-4 py-4">
            <fieldset>
              <div className="mb-2 flex items-center justify-between gap-2">
                <legend className="text-sm font-semibold text-slate-800">Meses de {anio}</legend>
                <button
                  type="button"
                  onClick={() => setMesesPdf(todosElegidos ? [] : mesesDisponibles)}
                  className="text-xs font-semibold text-boca-azul underline hover:text-boca-azul-claro"
                >
                  {todosElegidos ? "Quitar todos" : "Elegir todos"}
                </button>
              </div>
              <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-6">
                {MESES.map((m, i) => {
                  const disponible = mesesDisponibles.includes(i);
                  const elegido = mesesPdf.includes(i);
                  return (
                    <label
                      key={m}
                      title={MESES_LARGO[i]}
                      className={`flex items-center justify-center gap-1 rounded-md border px-1 py-1.5 text-xs font-semibold uppercase has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-boca-amarillo ${
                        !disponible
                          ? "cursor-not-allowed border-dashed border-slate-200 text-slate-300"
                          : elegido
                            ? "cursor-pointer border-boca-azul bg-boca-azul text-boca-amarillo"
                            : "cursor-pointer border-slate-200 text-slate-600 hover:border-boca-azul"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={elegido}
                        disabled={!disponible}
                        onChange={() => alternarMes(i)}
                        className="sr-only"
                      />
                      {m}
                    </label>
                  );
                })}
              </div>
            </fieldset>
            <p className="text-xs text-slate-500">
              {mesesPdf.length === 0
                ? "Elegí al menos un mes."
                : movimientosPdf === 0
                  ? "No hay altas ni bajas en los meses elegidos: el PDF va a salir vacío."
                  : mesesPdf.length === 1
                    ? "Altas y bajas del mes agrupadas por localidad."
                    : "Incluye un resumen por localidad de los meses elegidos y el detalle de cada mes con movimientos."}
              {" "}Para otro año, cambialo en el selector de año del listado.
            </p>
            {error && (
              <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
            )}
          </div>
          <div className="flex flex-col-reverse gap-2 border-t border-slate-200 px-4 py-3 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={() => dialogoPdf.current?.close()}
              className="rounded-md border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={generando || mesesPdf.length === 0}
              className="inline-flex items-center justify-center gap-1.5 rounded-md bg-boca-azul px-4 py-2 text-sm font-semibold text-boca-amarillo shadow transition hover:bg-boca-azul-claro disabled:opacity-60"
            >
              <FileDown className="h-4 w-4" aria-hidden />
              {generando
                ? "Generando…"
                : `Descargar PDF${mesesPdf.length > 1 ? ` (${mesesPdf.length} meses)` : ""}`}
            </button>
          </div>
        </form>
      </dialog>
    </section>
  );
}

function Cabecera({ titulo, onCerrar }: { titulo: string; onCerrar: () => void }) {
  return (
    <div className="flex items-center justify-between border-b border-slate-200 bg-boca-azul px-4 py-3 text-white">
      <h2 className="text-base font-bold">{titulo}</h2>
      <button
        type="button"
        onClick={onCerrar}
        aria-label="Cerrar"
        className="rounded-md p-1 hover:bg-boca-azul-claro hover:text-boca-amarillo"
      >
        <X className="h-5 w-5" aria-hidden />
      </button>
    </div>
  );
}
