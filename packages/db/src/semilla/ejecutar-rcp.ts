// Comando del curso de RCP en 2 partes (T-125): `pnpm --filter @novit/db semilla:rcp -- --respaldo=ARCHIVO`.
// Con `--simular` lo hace y lo deshace. Sin simular exige `--respaldo`: antes de confirmar escribe ahí
// las lecciones, los avances, las notas y las matrículas que había. Usa DATABASE_URL (el dueño de las
// tablas) y exige APP_ENTORNO=local o pruebas.

import { existsSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { crearClientePrisma } from '../conexion.js';
import { contenidoMuestraPermitido } from '../contenido-muestra.js';
import { reorganizarRcp, type ResultadoRcp } from './semilla-rcp.js';
import { verificarEntornoSemilla } from './semilla.js';

class Simulacion extends Error {
  constructor(readonly resultado: ResultadoRcp) {
    super('Simulación: no se guardó nada.');
  }
}

const TEXTO = {
  reorganizado: 'curso reorganizado en 2 partes',
  al_dia: 'el curso ya tiene 2 partes: no se cambió nada',
  distinto: 'el curso no tiene la estructura original: no se cambió nada',
} as const;

function informar({ respaldo: _, accion, ...cifras }: ResultadoRcp): void {
  console.log(`RCP: ${TEXTO[accion]}.`);
  if (accion === 'reorganizado') console.log(JSON.stringify(cifras));
}

async function principal(): Promise<void> {
  const argumentos = process.argv.slice(2).filter((a) => a !== '--');
  const simular = argumentos.includes('--simular');
  const respaldo = argumentos.find((a) => a.startsWith('--respaldo='))?.slice('--respaldo='.length);
  if (argumentos.length !== 1 || (!simular && !respaldo)) {
    throw new Error('Usa --simular o --respaldo=ARCHIVO.');
  }
  const envRaiz = resolve(import.meta.dirname, '../../../../.env');
  if (existsSync(envRaiz)) process.loadEnvFile(envRaiz);
  verificarEntornoSemilla(process.env);
  if (!contenidoMuestraPermitido(process.env)) {
    throw new Error('Es contenido de muestra y CONTENIDO_MUESTRA_PERMITIDO=false.');
  }

  const cliente = crearClientePrisma();
  try {
    const resultado = await cliente.$transaction(
      async (tx) => {
        const r = await reorganizarRcp(tx);
        if (respaldo && r.accion === 'reorganizado') {
          // `wx`: no reemplaza un respaldo anterior. Si no se puede escribir, no se guarda nada.
          writeFileSync(
            respaldo,
            JSON.stringify(r.respaldo, (_, v: unknown) => (typeof v === 'bigint' ? String(v) : v)),
            { flag: 'wx', mode: 0o600 },
          );
        }
        if (simular) throw new Simulacion(r);
        return r;
      },
      { timeout: 60_000, maxWait: 30_000 },
    );
    informar(resultado);
  } catch (error) {
    if (!(error instanceof Simulacion)) throw error;
    console.log('Simulación, no se guardó nada:');
    informar(error.resultado);
  } finally {
    await cliente.$disconnect();
  }
}

principal().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
