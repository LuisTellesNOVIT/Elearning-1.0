// Comando de los ejercicios interactivos (T-152 #587, T-155 #592): `pnpm --filter @novit/db semilla:ejercicios`. Con
// `-- --simular` lo hace y lo deshace. Usa DATABASE_URL (el dueño de las tablas) y exige
// APP_ENTORNO=local o pruebas. No borra nada.
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { crearClientePrisma } from '../conexion.js';
import { contenidoMuestraPermitido } from '../contenido-muestra.js';
import {
  agregarEjercicios,
  cursosConEjercicios,
  type ResultadoEjercicios,
} from './semilla-ejercicios.js';
import { verificarEntornoSemilla } from './semilla.js';

class Simulacion extends Error {
  constructor(readonly resultado: ResultadoEjercicios[]) {
    super('Simulación: no se guardó nada.');
  }
}

async function principal(): Promise<void> {
  const simular = process.argv.includes('--simular');
  const envRaiz = resolve(import.meta.dirname, '../../../../.env');
  if (existsSync(envRaiz)) process.loadEnvFile(envRaiz);
  verificarEntornoSemilla(process.env);
  if (!contenidoMuestraPermitido(process.env)) {
    throw new Error('Es contenido de muestra y CONTENIDO_MUESTRA_PERMITIDO=false.');
  }
  const cliente = crearClientePrisma();
  try {
    const r = await cliente.$transaction(
      async (tx) => {
        const hecho: ResultadoEjercicios[] = [];
        for (const c of cursosConEjercicios()) hecho.push(await agregarEjercicios(tx, c));
        if (simular) throw new Simulacion(hecho);
        return hecho;
      },
      { timeout: 300_000, maxWait: 30_000 },
    );
    for (const c of r) console.log(JSON.stringify(c));
  } catch (error) {
    if (!(error instanceof Simulacion)) throw error;
    console.log('Simulación, no se guardó nada:');
    for (const c of error.resultado) console.log(JSON.stringify(c));
  } finally {
    await cliente.$disconnect();
  }
}

principal().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
