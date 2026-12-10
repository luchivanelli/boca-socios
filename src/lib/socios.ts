import type { Estado, EstadoCuota, MetodoPago } from "@prisma/client";
import { METODOS_SIN_CUOTA } from "./constants";
import { prisma } from "./prisma";

/** Solo lo que hace falta de cada cuota: evita traer id, socioId y fecha en cada fila. */
const PAGO_CAMPOS = { anio: true, mes: true, estado: true } as const;

export type Cuota = { anio: number; mes: number };
type RegistroCuota = { anio: number; mes: number; estado: EstadoCuota };

export async function getSocio(id: number) {
  return prisma.socio.findUnique({
    where: { id },
    include: { pagos: { select: PAGO_CAMPOS, orderBy: [{ anio: "asc" }, { mes: "asc" }] } },
  });
}

/** Próximo Nº de socio libre: el más alto cargado + 1 (o 1 si no hay socios). */
export async function getProximoNroSocio() {
  const { _max } = await prisma.socio.aggregate({ _max: { nroSocio: true } });
  return (_max.nroSocio ?? 0) + 1;
}

/**
 * Años con cuotas registradas (GROUP BY en la base, no trae todas las filas).
 * Devuelve la lista para el selector (descendente, con el año actual) y el primer año
 * desde el que se cuentan cuotas. Una sola consulta para ambas cosas.
 */
export async function getResumenAnios() {
  const filas = await prisma.pago.groupBy({ by: ["anio"], orderBy: { anio: "desc" } });
  const anioActual = new Date().getFullYear();
  const anios = new Set(filas.map((f) => f.anio));
  anios.add(anioActual);
  const lista = [...anios].sort((a, b) => b - a);
  return { anios: lista, anioInicio: Math.min(lista[lista.length - 1], anioActual) };
}

/**
 * Primer año desde el que se cuentan cuotas: el más antiguo con registros en el sistema.
 * Antes de ese año no se le debe nada a nadie.
 */
export async function getAnioInicio() {
  return (await getResumenAnios()).anioInicio;
}

/** Estado de cada mes de un año como array de 12 (índice 0 = enero): PAGO, NULO o null si está impago. */
export function estadosDelAnio(pagos: RegistroCuota[], anio: number): (EstadoCuota | null)[] {
  const estados: (EstadoCuota | null)[] = Array(12).fill(null);
  for (const p of pagos) if (p.anio === anio) estados[p.mes - 1] = p.estado;
  return estados;
}

/** Último mes que ya debería estar pago para el año dado (0 si el año es futuro). */
export function ultimoMesExigible(anio: number, hoy = new Date()) {
  const anioActual = hoy.getFullYear();
  if (anio < anioActual) return 12;
  if (anio > anioActual) return 0;
  return hoy.getMonth() + 1;
}

/** El socio no lleva cuotas (débito automático o bebé): no se marcan meses y nunca es deudor. */
export function sinCuotas(socio: { metodoPago: MetodoPago }) {
  return METODOS_SIN_CUOTA.includes(socio.metodoPago);
}

/**
 * Cuotas adeudadas: todos los meses sin registro (ni PAGO ni NULO) desde enero de
 * `anioInicio` hasta el mes actual. La deuda se arrastra de un año al siguiente.
 * Ej.: en febrero 2027, si no pagó noviembre y diciembre 2026 ni enero 2027, debe 3 cuotas.
 * Devuelve [] para inactivos y para los métodos sin cuota (débito automático, bebé).
 */
export function calcularDeuda(
  socio: { estado: Estado; metodoPago: MetodoPago; pagos: RegistroCuota[] },
  anioInicio: number,
  hoy = new Date(),
): Cuota[] {
  if (socio.estado === "INACTIVO" || sinCuotas(socio)) return [];
  const registradas = new Set(socio.pagos.map((p) => `${p.anio}-${p.mes}`));
  const deuda: Cuota[] = [];
  for (let anio = anioInicio; anio <= hoy.getFullYear(); anio++) {
    const limite = ultimoMesExigible(anio, hoy);
    for (let mes = 1; mes <= limite; mes++) {
      if (!registradas.has(`${anio}-${mes}`)) deuda.push({ anio, mes });
    }
  }
  return deuda;
}

export type AltasBajasLocalidad = { localidad: string; altas: number; bajas: number };

export type AltasBajasPorMes = {
  altas: number[];
  bajas: number[];
  /** Por mes (índice 0 = enero): altas y bajas agrupadas por localidad, en orden alfabético. */
  porLocalidad: AltasBajasLocalidad[][];
};

/**
 * Cantidad de altas y bajas por mes (índice 0 = enero) según las fechas cargadas en cada ficha,
 * con el detalle por localidad de cada mes.
 */
export async function getAltasBajasPorMes(anio: number): Promise<AltasBajasPorMes> {
  const desde = new Date(Date.UTC(anio, 0, 1));
  const hasta = new Date(Date.UTC(anio + 1, 0, 1));
  const socios = await prisma.socio.findMany({
    where: {
      OR: [{ fechaAlta: { gte: desde, lt: hasta } }, { fechaBaja: { gte: desde, lt: hasta } }],
    },
    select: { fechaAlta: true, fechaBaja: true, localidad: true },
  });
  const altas = Array<number>(12).fill(0);
  const bajas = Array<number>(12).fill(0);
  // Por mes: clave normalizada de la localidad → conteo (así "arroyo seco" y "Arroyo Seco" suman juntas).
  const grupos = Array.from({ length: 12 }, () => new Map<string, AltasBajasLocalidad>());

  function sumar(mes: number, localidad: string, tipo: "altas" | "bajas") {
    const nombre = localidad.trim() || "Sin localidad";
    const clave = nombre.toLocaleLowerCase("es");
    const grupo = grupos[mes].get(clave) ?? { localidad: nombre, altas: 0, bajas: 0 };
    grupo[tipo]++;
    grupos[mes].set(clave, grupo);
  }

  for (const s of socios) {
    if (s.fechaAlta && s.fechaAlta.getUTCFullYear() === anio) {
      altas[s.fechaAlta.getUTCMonth()]++;
      sumar(s.fechaAlta.getUTCMonth(), s.localidad, "altas");
    }
    if (s.fechaBaja && s.fechaBaja.getUTCFullYear() === anio) {
      bajas[s.fechaBaja.getUTCMonth()]++;
      sumar(s.fechaBaja.getUTCMonth(), s.localidad, "bajas");
    }
  }

  const porLocalidad = grupos.map((g) =>
    [...g.values()].sort((a, b) => a.localidad.localeCompare(b.localidad, "es")),
  );
  return { altas, bajas, porLocalidad };
}

