import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { crearSocio } from "@/actions/socios";
import { SocioForm } from "@/components/SocioForm";
import { getProximoNroSocio } from "@/lib/socios";

// El próximo Nº de socio depende de los datos cargados: no se puede generar en el build.
export const dynamic = "force-dynamic";

export default async function NuevoSocioPage() {
  const proximoNroSocio = await getProximoNroSocio();

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div>
        <Link href="/" className="inline-flex items-center gap-1 text-sm text-slate-500 hover:underline">
          <ArrowLeft className="h-4 w-4" aria-hidden />
          Volver al listado
        </Link>
        <h1 className="mt-1 text-2xl font-bold text-boca-azul">Nuevo socio</h1>
      </div>
      <div className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
        <SocioForm action={crearSocio} textoBoton="Crear socio" proximoNroSocio={proximoNroSocio} />
      </div>
    </div>
  );
}
