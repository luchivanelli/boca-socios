"use client";

import { useMemo, useRef, useState } from "react";
import { ArrowLeft, Megaphone, Send, SkipForward, X } from "lucide-react";
import {
  getDifusion,
  registrarAviso,
  type DestinatarioDifusion,
  type FiltrosDifusion,
} from "@/actions/difusion";

type Props = {
  filtros: FiltrosDifusion;
  /** Deudores que cumplen los filtros (incluye los que no tienen teléfono). */
  total: number;
  descripcion: string;
};

type Estado = "enviado" | "salteado";

/** Días desde el último aviso que se consideran "recientes" para omitirlos. */
const DIAS_RECIENTES = 7;

function esReciente(iso: string | null) {
  if (!iso) return false;
  return Date.now() - new Date(iso).getTime() < DIAS_RECIENTES * 24 * 60 * 60 * 1000;
}

function fechaCorta(iso: string) {
  return new Date(iso).toLocaleDateString("es-AR", { day: "2-digit", month: "2-digit" });
}

/**
 * Envío asistido: abre WhatsApp con el mensaje personalizado de un socio por vez.
 * El usuario toca Enviar en WhatsApp, vuelve y la app ya muestra el siguiente.
 */
export function Difusion({ filtros, total, descripcion }: Props) {
  const dialogo = useRef<HTMLDialogElement>(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lista, setLista] = useState<DestinatarioDifusion[] | null>(null);
  const [sinTelefono, setSinTelefono] = useState(0);
  const [omitirRecientes, setOmitirRecientes] = useState(true);
  const [iniciada, setIniciada] = useState(false);
  const [indice, setIndice] = useState(0);
  const [estados, setEstados] = useState<Map<number, Estado>>(new Map());

  const cola = useMemo(
    () => (lista ?? []).filter((d) => !(omitirRecientes && esReciente(d.ultimoAviso))),
    [lista, omitirRecientes],
  );
  const recientes = (lista?.length ?? 0) - cola.length;
  const actual = cola[indice];
  const enviados = [...estados.values()].filter((e) => e === "enviado").length;
  const terminada = iniciada && indice >= cola.length;

  async function abrir() {
    setError(null);
    setIniciada(false);
    setIndice(0);
    setEstados(new Map());
    dialogo.current?.showModal();
    setCargando(true);
    try {
      const datos = await getDifusion(filtros);
      setLista(datos.destinatarios);
      setSinTelefono(datos.sinTelefono);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo cargar la lista.");
    } finally {
      setCargando(false);
    }
  }

  function cerrar() {
    dialogo.current?.close();
  }

  function enviar() {
    if (!actual) return;
    // window.open debe ir directo en el click para que el navegador no lo bloquee.
    window.open(actual.link, "_blank", "noopener,noreferrer");
    setEstados((m) => new Map(m).set(actual.id, "enviado"));
    setIndice((i) => i + 1);
    registrarAviso(actual.id).catch(() => {
      // Si falla el registro no se corta la difusión: el mensaje ya se abrió.
    });
  }

  function saltear() {
    if (!actual) return;
    setEstados((m) => new Map(m).set(actual.id, "salteado"));
    setIndice((i) => i + 1);
  }

  function volver() {
    setIndice((i) => Math.max(0, i - 1));
  }

  const progreso = cola.length > 0 ? Math.min(100, Math.round((indice / cola.length) * 100)) : 0;

  return (
    <>
      <div className="flex flex-col gap-2 rounded-lg border border-[#25D366]/40 bg-[#25D366]/5 p-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="text-sm">
          <p className="font-semibold text-slate-800">Difusión por WhatsApp</p>
          <p className="text-xs text-slate-600">
            {descripcion}: <strong>{total}</strong> {total === 1 ? "socio" : "socios"}. Usá los
            filtros de abajo para elegir a quiénes avisar.
          </p>
        </div>
        <button
          type="button"
          onClick={abrir}
          disabled={total === 0}
          className="inline-flex items-center justify-center gap-2 rounded-md bg-[#25D366] px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-[#1ebe5b] disabled:opacity-50"
        >
          <Megaphone className="h-4 w-4" aria-hidden />
          Iniciar difusión
        </button>
      </div>

      <dialog
        ref={dialogo}
        className="m-auto w-[calc(100%-2rem)] max-w-lg rounded-lg border border-slate-200 bg-white p-0 shadow-xl backdrop:bg-boca-azul-oscuro/60"
      >
        <div className="flex max-h-[90vh] flex-col">
          <div className="flex items-center justify-between bg-boca-azul px-4 py-3 text-white">
            <h2 className="flex items-center gap-2 text-base font-bold">
              <Megaphone className="h-5 w-5 text-boca-amarillo" aria-hidden />
              Difusión por WhatsApp
            </h2>
            <button type="button" onClick={cerrar} aria-label="Cerrar" className="rounded-md p-1 hover:bg-boca-azul-claro">
              <X className="h-5 w-5" aria-hidden />
            </button>
          </div>

          <div className="space-y-4 overflow-y-auto px-4 py-4">
            {cargando && <p className="py-8 text-center text-sm text-slate-500">Preparando la lista…</p>}
            {error && (
              <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
            )}

            {/* Paso 1: resumen antes de empezar */}
            {lista && !iniciada && (
              <>
                <p className="text-sm text-slate-700">{descripcion}.</p>
                <ul className="space-y-1 rounded-md bg-slate-50 p-3 text-sm">
                  <li>
                    Con teléfono: <strong>{lista.length}</strong>
                  </li>
                  {sinTelefono > 0 && (
                    <li className="text-slate-500">Sin teléfono (se omiten): {sinTelefono}</li>
                  )}
                  {recientes > 0 && omitirRecientes && (
                    <li className="text-slate-500">
                      Avisados en los últimos {DIAS_RECIENTES} días (se omiten): {recientes}
                    </li>
                  )}
                  <li>
                    Para enviar ahora: <strong className="text-boca-azul">{cola.length}</strong>
                  </li>
                </ul>
                <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    checked={omitirRecientes}
                    onChange={(e) => setOmitirRecientes(e.target.checked)}
                    className="h-4 w-4 accent-boca-azul"
                  />
                  Omitir a quienes ya se avisó en los últimos {DIAS_RECIENTES} días
                </label>
                <div className="space-y-1 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                  <p>
                    <strong>Cómo funciona:</strong> la app abre WhatsApp con el mensaje de cada socio.
                    Tocás Enviar, volvés acá y ya aparece el siguiente.
                  </p>
                  <p>
                    <strong>Ojo:</strong> mandar muchos mensajes seguidos a números que no tienen
                    agendada la peña puede hacer que WhatsApp bloquee el número. Conviene hacerlo en
                    tandas de 30 a 50 y repartirlas en el día. Podés cerrar y retomar: los ya avisados
                    se omiten.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setIniciada(true)}
                  disabled={cola.length === 0}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-boca-azul px-4 py-2.5 text-sm font-semibold text-boca-amarillo shadow transition hover:bg-boca-azul-claro disabled:opacity-50"
                >
                  Empezar ({cola.length})
                </button>
              </>
            )}

            {/* Paso 2: un socio por vez */}
            {iniciada && actual && (
              <>
                <div>
                  <div className="mb-1 flex justify-between text-xs text-slate-600">
                    <span>
                      {indice + 1} de {cola.length}
                    </span>
                    <span>{enviados} enviados</span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-slate-200">
                    <div className="h-full bg-[#25D366] transition-all" style={{ width: `${progreso}%` }} />
                  </div>
                </div>

                <div className="rounded-lg border border-slate-200 p-4">
                  <p className="text-xs text-slate-500">Socio Nº {actual.nroSocio}</p>
                  <p className="text-lg font-bold text-boca-azul">
                    {actual.apellido}, {actual.nombre}
                  </p>
                  <p className="font-mono text-sm text-slate-600">{actual.telefono}</p>
                  <p className="mt-2 text-sm text-slate-700">
                    Debe <strong>{actual.cuotas}</strong> {actual.cuotas === 1 ? "cuota" : "cuotas"}:{" "}
                    {actual.detalle}
                  </p>
                  {actual.ultimoAviso && (
                    <p className="mt-1 text-xs text-slate-400">Último aviso: {fechaCorta(actual.ultimoAviso)}</p>
                  )}
                </div>

                <button
                  type="button"
                  onClick={enviar}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-[#25D366] px-4 py-3 text-base font-semibold text-white shadow transition hover:bg-[#1ebe5b]"
                >
                  <Send className="h-5 w-5" aria-hidden />
                  Abrir WhatsApp y pasar al siguiente
                </button>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={volver}
                    disabled={indice === 0}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-md border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                  >
                    <ArrowLeft className="h-4 w-4" aria-hidden />
                    Anterior
                  </button>
                  <button
                    type="button"
                    onClick={saltear}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-md border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Saltear
                    <SkipForward className="h-4 w-4" aria-hidden />
                  </button>
                </div>
              </>
            )}

            {/* Paso 3: fin */}
            {terminada && (
              <div className="space-y-3 py-4 text-center">
                <p className="text-4xl">✅</p>
                <p className="text-lg font-bold text-boca-azul">Difusión terminada</p>
                <p className="text-sm text-slate-600">
                  Enviados: <strong>{enviados}</strong> · Salteados:{" "}
                  <strong>{[...estados.values()].filter((e) => e === "salteado").length}</strong>
                </p>
                <button
                  type="button"
                  onClick={cerrar}
                  className="rounded-md bg-boca-azul px-5 py-2 text-sm font-semibold text-boca-amarillo hover:bg-boca-azul-claro"
                >
                  Cerrar
                </button>
              </div>
            )}
          </div>
        </div>
      </dialog>
    </>
  );
}
