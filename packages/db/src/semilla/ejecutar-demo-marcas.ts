// Comando de la segunda marca para las demostraciones (T-172 #625): `pnpm --filter @novit/db semilla:demo-marcas`.
// Con `-- --simular` lo hace y lo deshace. Usa DATABASE_URL (el dueño de las tablas), exige
// APP_ENTORNO=local o pruebas y lee las claves de DEMO_MARCAS_CLAVE y DEMO_MARCAS_PIN. No borra nada.
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { crearClientePrisma } from '../conexion.js';
import { contenidoMuestraPermitido } from '../contenido-muestra.js';
import {
  cargarDemoMarcas,
  type ResumenDemoMarcas,
  VARIABLE_CLAVE,
  VARIABLE_PIN,
} from './semilla-demo-marcas.js';
import { verificarEntornoSemilla } from './semilla.js';

class Simulacion extends Error {
  constructor(readonly resultado: ResumenDemoMarcas) {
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
        const hecho = await cargarDemoMarcas(tx, new Date(), {
          clave: process.env[VARIABLE_CLAVE],
          pin: process.env[VARIABLE_PIN],
        });
        if (simular) throw new Simulacion(hecho);
        return hecho;
      },
      { timeout: 300_000, maxWait: 30_000 },
    );
    console.log(JSON.stringify(r, null, 2));
  } catch (error) {
    if (!(error instanceof Simulacion)) throw error;
    console.log('Simulación, no se guardó nada:');
    console.log(JSON.stringify(error.resultado, null, 2));
  } finally {
    await cliente.$disconnect();
  }
}

principal().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
