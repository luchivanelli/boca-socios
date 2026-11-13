/**
 * Actualiza las cuotas pagas de los socios existentes según src/socios.xlsx (hoja "2026").
 *
 *   npx tsx scripts/actualizar-pagos.mts              -> simulación: no escribe nada
 *   npx tsx scripts/actualizar-pagos.mts --aplicar    -> escribe en una transacción
 *
 * Reglas:
 * - Se busca al socio por nº de socio. Los que no están en la base se informan y se saltan.
 * - Cada mes con X se marca como PAGO (si estaba NULO o impago, pasa a PAGO).
 * - Nunca se borra nada: si en la base hay un mes pago sin X en la planilla, solo se informa.
 */
import { PrismaClient } from "@prisma/client";
import XLSX from "xlsx";

const ARCHIVO = "src/socios.xlsx";
const HOJA = "2026";
const ANIO = 2026;
const COL_PRIMER_MES = 5; // columna F = enero

const aplicar = process.argv.includes("--aplicar");

async function main() {
  const ws = XLSX.readFile(ARCHIVO).Sheets[HOJA];
  if (!ws) throw new Error(`No existe la hoja ${HOJA}`);
  const filas = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: "" }).slice(1);

  // nº de socio -> meses con X
  const planilla = new Map<number, Set<number>>();
  const repetidos: number[] = [];
  for (const f of filas) {
    const nro = Number(String(f[2] ?? "").trim());
    if (!Number.isInteger(nro) || nro <= 0) continue;
    if (planilla.has(nro)) repetidos.push(nro);
    const meses = planilla.get(nro) ?? new Set<number>();
    for (let i = 0; i < 12; i++) {
      if (/^x$/i.test(String(f[COL_PRIMER_MES + i] ?? "").trim())) meses.add(i + 1);
    }
    planilla.set(nro, meses);
  }

  const prisma = new PrismaClient();
  const socios = await prisma.socio.findMany({
    select: {
      id: true, nroSocio: true, apellido: true, nombre: true, metodoPago: true,
      pagos: { where: { anio: ANIO }, select: { mes: true, estado: true } },
    },
  });
  const porNro = new Map(socios.map((s) => [s.nroSocio, s]));

  const faltan: number[] = [];
  const nuevos: { socioId: number; mes: number }[] = [];
  const deNuloAPago: { socioId: number; mes: number }[] = [];
  const pagosSinX: string[] = [];
  const sociosActualizados = new Set<number>();

  for (const [nro, meses] of planilla) {
    const s = porNro.get(nro);
    if (!s) {
      if (meses.size > 0) faltan.push(nro);
      continue;
    }
    const enBase = new Map(s.pagos.map((p) => [p.mes, p.estado]));
    for (const mes of meses) {
      const est = enBase.get(mes);
      if (est === "PAGO") continue;
      if (est === "NULO") deNuloAPago.push({ socioId: s.id, mes });
      else nuevos.push({ socioId: s.id, mes });
      sociosActualizados.add(nro);
    }
    for (const p of s.pagos) {
      if (p.estado === "PAGO" && !meses.has(p.mes)) pagosSinX.push(`${nro} ${s.apellido}, ${s.nombre}: mes ${p.mes}`);
    }
  }

  const porMes = new Map<number, number>();
  for (const c of [...nuevos, ...deNuloAPago]) porMes.set(c.mes, (porMes.get(c.mes) ?? 0) + 1);

  console.log(`Socios en planilla: ${planilla.size} | en la base: ${socios.length}`);
  console.log(`Nº de socio repetidos en la planilla: ${repetidos.length ? repetidos.join(", ") : "ninguno"}`);
  console.log(`Socios de la planilla (con X) que no están en la base: ${faltan.length}${faltan.length ? ` -> ${faltan.join(", ")}` : ""}`);
  console.log(`Socios a actualizar: ${sociosActualizados.size}`);
  console.log(`Cuotas nuevas como PAGO: ${nuevos.length} | NULO -> PAGO: ${deNuloAPago.length}`);
  console.log("Por mes:", [...porMes.entries()].sort((a, b) => a[0] - b[0]).map(([m, n]) => `${m}:${n}`).join("  "));
  console.log(`Pagos en la base sin X en la planilla (no se tocan): ${pagosSinX.length}`);
  for (const l of pagosSinX.slice(0, 30)) console.log("  " + l);

  if (!aplicar) {
    console.log("\nSimulación: no se escribió nada. Agregá --aplicar para guardar.");
    await prisma.$disconnect();
    return;
  }

  const r = await prisma.$transaction(
    async (tx) => {
      const creados = await tx.pago.createMany({
        data: nuevos.map((c) => ({ socioId: c.socioId, anio: ANIO, mes: c.mes, estado: "PAGO" as const })),
        skipDuplicates: true,
      });
      let cambiados = 0;
      for (const c of deNuloAPago) {
        await tx.pago.update({
          where: { socioId_anio_mes: { socioId: c.socioId, anio: ANIO, mes: c.mes } },
          data: { estado: "PAGO", fecha: new Date() },
        });
        cambiados++;
      }
      return { creados: creados.count, cambiados };
    },
    { timeout: 5 * 60 * 1000 },
  );
  console.log(`\nListo: ${r.creados} cuotas nuevas marcadas como pagas, ${r.cambiados} pasaron de NULO a PAGO.`);
  await prisma.$disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
