import { mkdir, open, rm, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { CARPETA_LOCAL } from './rutas.js';

/** Un bloqueo abandonado (p. ej. por un proceso cortado) se descarta después de este tiempo. */
const BLOQUEO_ABANDONADO_MS = 3 * 60_000;

/**
 * Toma un bloqueo entre los procesos de Playwright para un dato que comparten varios escenarios
 * (p. ej. el DNI 45392423 de CP-SEG-01 y CP-SEG-19). Devuelve la función que lo suelta.
 */
export async function tomarBloqueo(nombre: string): Promise<() => Promise<void>> {
  const carpeta = join(CARPETA_LOCAL, 'bloqueos');
  await mkdir(carpeta, { recursive: true });
  const archivo = join(carpeta, `${nombre}.lock`);
  for (;;) {
    try {
      const f = await open(archivo, 'wx');
      await f.close();
      return () => rm(archivo, { force: true });
    } catch {
      const info = await stat(archivo).catch(() => null);
      if (info !== null && Date.now() - info.mtimeMs > BLOQUEO_ABANDONADO_MS) {
        await rm(archivo, { force: true });
      }
      await new Promise((r) => setTimeout(r, 200));
    }
  }
}
