import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * En local carga el .env de la raíz del monorepo (Node 24: process.loadEnvFile).
 * En Vercel las variables ya vienen del proyecto y no hay .env.
 */
export function cargarEntornoLocal(): void {
  for (const ruta of [resolve(process.cwd(), '.env'), resolve(process.cwd(), '../../.env')]) {
    if (existsSync(ruta)) {
      process.loadEnvFile(ruta);
      return;
    }
  }
}
