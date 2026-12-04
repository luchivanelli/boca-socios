import { Sorteo, type OpcionCorte, type Participante } from "@/components/Sorteo";
import { MESES_LARGO } from "@/lib/constants";
import { requerirSesion } from "@/lib/auth";
import { getTodosLosSocios } from "@/lib/listado";
import type { SearchParams } from "@/lib/params";

export const dynamic = "force-dynamic";

/** Últimos 5 meses (del actual hacia atrás) como opciones de "al día hasta". */
function opcionesCorte(hoy: Date): OpcionCorte[] {
  return Array.from({ length: 5 }, (_, i) => {
    const fecha = new Date(hoy.getFullYear(), hoy.getMonth() - i, 1);
    const anio = fecha.getFullYear();
    const mes = fecha.getMonth() + 1;
    return {
      valor: `${anio}-${String(mes).padStart(2, "0")}`,
      etiqueta: `${MESES_LARGO[mes - 1]} ${anio}`,
      mes: MESES_LARGO[mes - 1].toLowerCase(),
    };
  });
}

export default async function SorteoPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requerirSesion("superadmin");
  const sp = await searchParams;
  const hoy = new Date();
  const opciones = opcionesCorte(hoy);
  const hastaParam = Array.isArray(sp.hasta) ? sp.hasta[0] : sp.hasta;
  const corte = opciones.find((o) => o.valor === hastaParam) ?? opciones[0];
  const [anioCorte, mesCorte] = corte.valor.split("-").map(Number);

  // Participan solo los activos sin cuotas adeudadas hasta el mes elegido (incluye débito
  // automático). Se calcula la deuda como si "hoy" fuera ese mes: cuenta lo exigible hasta ahí.
  const filas = await getTodosLosSocios(
    { estado: "ACTIVO", cuotas: "al-dia", orden: "nroSocio-asc" },
    anioCorte,
    new Date(anioCorte, mesCorte - 1, 15),
  );
  const participantes: Participante[] = filas.map(({ socio }) => ({
    id: socio.id,
    nombre: socio.nombre,
    apellido: socio.apellido,
    nroSocio: socio.nroSocio,
  }));

  const tituloPorDefecto = `Sorteo de ${MESES_LARGO[hoy.getMonth()].toLowerCase()}`;

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div>
        <h1 className="text-xl font-bold text-boca-azul sm:text-2xl">Sorteo</h1>
        <p className="text-sm text-slate-600">
          Participan únicamente los socios activos que están al día con las cuotas hasta el mes
          que elijas. La animación ocupa toda la pantalla en formato vertical, lista para grabar y
          subir a Instagram.
        </p>
      </div>
      <Sorteo
        participantes={participantes}
        tituloPorDefecto={tituloPorDefecto}
        opcionesCorte={opciones}
        corte={corte.valor}
      />
    </div>
  );
}
