// Comando del video de RCP (T-112, #519): `pnpm --filter @novit/db semilla:video-rcp`.
// Pone el video de muestra en su lección de una base ya cargada, sin correr la semilla base. Con
// `--simular` lo hace y lo deshace. Usa DATABASE_URL (el dueño de las tablas) y exige
// APP_ENTORNO=local o pruebas.

import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { crearClientePrisma } from '../conexion.js';
import { contenidoMuestraPermitido } from '../contenido-muestra.js';
import { type AccionVideoRcp, cargarVideoRcp, LECCION_RCP } from './semilla-video-rcp.js';
import { verificarEntornoSemilla } from './semilla.js';

class Simulacion extends Error {
  constructor(readonly accion: AccionVideoRcp) {
    super('Simulación: no se guardó nada.');
  }
}

const TEXTO = {
  puesto: 'video puesto en la lección',
  al_dia: 'la lección ya tiene el video, al día',
  editada: 'la lección tiene otro recurso: no se toca',
  sin_leccion: 'no existe la lección: no se cambió nada',
} as const;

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
    throw new Error('El video es contenido de muestra y CONTENIDO_MUESTRA_PERMITIDO=false.');
  }

  const cliente = crearClientePrisma();
  try {
    const accion = await cliente.$transaction(
      async (tx) => {
        const r = await cargarVideoRcp(tx);
        if (argumentos.includes('--simular')) throw new Simulacion(r);
        return r;
      },
      { timeout: 60_000, maxWait: 30_000 },
    );
    console.log(`${LECCION_RCP.titulo}: ${TEXTO[accion]}.`);
  } catch (error) {
    if (!(error instanceof Simulacion)) throw error;
    console.log(`Simulación, no se guardó nada. ${LECCION_RCP.titulo}: ${TEXTO[error.accion]}.`);
  } finally {
    await cliente.$disconnect();
  }
}

principal().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
