"use server";

import type { MetodoPago } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { getSesion } from "@/lib/auth";
import { describirCuotas } from "@/lib/cuotas";
import { getDetalleDeuda, getTodosLosSocios } from "@/lib/listado";
import type { OrdenDeudores } from "@/lib/params";
import { prisma } from "@/lib/prisma";
import { linkWhatsApp, mensajeDeuda } from "@/lib/whatsapp";

export type FiltrosDifusion = {
  q?: string;
  metodoPago?: MetodoPago;
  minDeuda?: number;
  maxDeuda?: number;
  orden?: OrdenDeudores;
};

export type DestinatarioDifusion = {
  id: number;
  nroSocio: number;
  nombre: string;
  apellido: string;
  telefono: string;
  cuotas: number;
  detalle: string;
  /** Link de WhatsApp con el mensaje personalizado ya armado. */
  link: string;
  /** Fecha ISO del último aviso, o null si nunca se le avisó. */
  ultimoAviso: string | null;
};

async function exigirSesion() {
  if (!(await getSesion())) throw new Error("Sesión vencida. Volvé a ingresar.");
}

/** Deudores que cumplen los filtros, con el mensaje de WhatsApp de cada uno ya armado. */
export async function getDifusion(filtros: FiltrosDifusion) {
  await exigirSesion();
  const hoy = new Date();
  const filas = await getTodosLosSocios(
    {
      q: filtros.q,
      estado: "ACTIVO",
      metodoPago: filtros.metodoPago,
      cuotas: "deudores",
      minDeuda: filtros.minDeuda,
      maxDeuda: filtros.maxDeuda,
      orden: filtros.orden,
    },
    hoy.getFullYear(),
    hoy,
  );
  const conTelefono = filas.filter((f) => f.socio.telefono);
  const detalle = await getDetalleDeuda(conTelefono.map((f) => f.socio.id), hoy);

  const destinatarios: DestinatarioDifusion[] = conTelefono.map(({ socio }) => {
    const cuotas = detalle.get(socio.id) ?? [];
    return {
      id: socio.id,
      nroSocio: socio.nroSocio,
      nombre: socio.nombre,
      apellido: socio.apellido,
      telefono: socio.telefono!,
      cuotas: cuotas.length,
      detalle: describirCuotas(cuotas),
      link: linkWhatsApp(socio.telefono!, mensajeDeuda(socio, cuotas)),
      ultimoAviso: socio.ultimoAviso ? socio.ultimoAviso.toISOString() : null,
    };
  });

  return { destinatarios, sinTelefono: filas.length - conTelefono.length };
}

/** Guarda la fecha del aviso en la ficha del socio. */
export async function registrarAviso(socioId: number) {
  await exigirSesion();
  await prisma.socio.update({ where: { id: socioId }, data: { ultimoAviso: new Date() } });
  revalidatePath("/deudores");
}
