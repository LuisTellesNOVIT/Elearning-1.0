// Comando de los cursos en 2 partes (T-125, T-127, T-130): `pnpm --filter @novit/db semilla:partes -- --respaldo=ARCHIVO`.
// Con `--simular` lo hace y lo deshace. Sin simular exige `--respaldo`: antes de confirmar escribe ahí
// las lecciones, los avances, las notas y las matrículas que había. Usa DATABASE_URL (el dueño de las
// tablas) y exige APP_ENTORNO=local o pruebas.

import { existsSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { crearClientePrisma } from '../conexion.js';
import { contenidoMuestraPermitido } from '../contenido-muestra.js';
import { CURSOS_EN_PARTES } from './datos-partes.js';
import { CURSOS_REHECHOS } from './datos-rehacer.js';
import { reorganizarCurso, type ResultadoPartes } from './semilla-partes.js';
import { rehacerCurso } from './semilla-rehacer.js';
import { verificarEntornoSemilla } from './semilla.js';

type Resultados = Record<string, ResultadoPartes>;

class Simulacion extends Error {
  constructor(readonly resultado: Resultados) {
    super('Simulación: no se guardó nada.');
  }
}

const TEXTO = {
  reorganizado: 'curso reorganizado en 2 partes',
  al_dia: 'el curso ya tiene 2 partes: no se cambió nada',
  distinto: 'el curso no tiene la estructura original o ya lo empezaron: no se cambió nada',
} as const;

function informar(resultados: Resultados): void {
  for (const [curso, r] of Object.entries(resultados)) {
    console.log(`${curso}: ${TEXTO[r.accion]}.`);
    if (r.accion === 'reorganizado') {
      console.log(JSON.stringify({ ...r, accion: undefined, respaldo: undefined }));
    }
  }
}

async function principal(): Promise<void> {
  const argumentos = process.argv.slice(2).filter((a) => a !== '--');
  const simular = argumentos.includes('--simular');
  const respaldo = argumentos.find((a) => /^--respaldo=.+/.test(a))?.slice('--respaldo='.length);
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
        const r: Resultados = {};
        for (const c of CURSOS_EN_PARTES) r[c.codigo] = await reorganizarCurso(tx, c);
        for (const c of CURSOS_REHECHOS) r[c.codigo] = await rehacerCurso(tx, c);
        const cambiados = Object.entries(r).filter(([, x]) => x.accion === 'reorganizado');
        if (respaldo && cambiados.length > 0) {
          // `wx`: no reemplaza un respaldo anterior. Si no se puede escribir, no se guarda nada.
          writeFileSync(
            respaldo,
            JSON.stringify(
              Object.fromEntries(cambiados.map(([curso, x]) => [curso, x.respaldo])),
              (_, v: unknown) => (typeof v === 'bigint' ? String(v) : v),
            ),
            { flag: 'wx', mode: 0o600 },
          );
        }
        if (simular) throw new Simulacion(r);
        return r;
      },
      { timeout: 240_000, maxWait: 30_000 },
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
