// Comando de los videos de los cursos (T-112 #519, T-121 #532): `pnpm --filter @novit/db semilla:videos`.
// Pone cada video de muestra en su lección de una base ya cargada, sin correr la semilla base. Con
// `--simular` lo hace y lo deshace. Usa DATABASE_URL (el dueño de las tablas) y exige
// APP_ENTORNO=local o pruebas.

import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { crearClientePrisma } from '../conexion.js';
import { contenidoMuestraPermitido } from '../contenido-muestra.js';
import { type AccionVideo, cargarVideos, type ResultadoVideo } from './semilla-videos.js';
import { verificarEntornoSemilla } from './semilla.js';

class Simulacion extends Error {
  constructor(readonly resultado: ResultadoVideo[]) {
    super('Simulación: no se guardó nada.');
  }
}

const TEXTO: Record<AccionVideo, string> = {
  puesto: 'video puesto en la lección',
  creada: 'lección agregada con su video',
  al_dia: 'la lección ya tiene el video, al día',
  editada: 'la lección tiene otro recurso: no se toca',
  con_avance: 'hay trabajadores con avance: agrega la lección desde la consola',
  sin_leccion: 'no existe el curso o la lección: no se cambió nada',
};

function informar(resultado: ResultadoVideo[]): void {
  for (const { video, accion, presentacion } of resultado) {
    const extra = presentacion ? '; puesto como presentación del curso' : '';
    console.log(`${video.curso} · ${video.leccion}: ${TEXTO[accion]}${extra}.`);
  }
}

async function principal(): Promise<void> {
  const argumentos = process.argv.slice(2).filter((a) => a !== '--');
  const desconocido = argumentos.find((a) => a !== '--simular');
  if (desconocido !== undefined) {
    throw new Error(`Opción desconocida: ${desconocido}. La única opción es --simular.`);
  }
  const envRaiz = resolve(import.meta.dirname, '../../../../.env');
  if (existsSync(envRaiz)) process.loadEnvFile(envRaiz);
  verificarEntornoSemilla(process.env);
  if (!contenidoMuestraPermitido(process.env)) {
    throw new Error('Los videos son contenido de muestra y CONTENIDO_MUESTRA_PERMITIDO=false.');
  }

  const cliente = crearClientePrisma();
  try {
    const resultado = await cliente.$transaction(
      async (tx) => {
        const r = await cargarVideos(tx);
        if (argumentos.includes('--simular')) throw new Simulacion(r);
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
