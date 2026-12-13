import { createBdd, test as base } from 'playwright-bdd';
import { tomarBloqueo } from '../bloqueos.js';
import { respaldarIntegraciones, restaurarIntegraciones } from '../datos-integraciones.js';

/**
 * Estado de un escenario que comparten sus pasos (p. ej. los ids de los datos que creó el «Dado»).
 * Cada archivo de pasos define y comprueba la forma de lo que guarda.
 */
export type Mundo = Record<string, unknown>;

/**
 * Fixtures que comparten los pasos:
 * - `mundo` (#60) y `contexto` (#59): estado de un escenario; cada uno empieza vacío.
 * - `bloquear`: toma un bloqueo entre procesos que se suelta al terminar el escenario.
 * - `integraciones` (#75): las filas de integración son únicas; el escenario que las cambia toma
 *   su bloqueo y al terminar las deja como estaban.
 */
export const test = base.extend<{
  mundo: Mundo;
  contexto: Map<string, unknown>;
  bloquear: (nombre: string) => Promise<void>;
  /** 'bloqueadas' mientras el escenario tiene el bloqueo de las integraciones. */
  integraciones: 'bloqueadas';
}>({
  // eslint-disable-next-line no-empty-pattern -- Playwright exige desestructurar los fixtures.
  mundo: async ({}, usar) => {
    await usar({});
  },
  // eslint-disable-next-line no-empty-pattern -- Playwright exige desestructurar los fixtures.
  contexto: async ({}, usar) => {
    await usar(new Map());
  },
  // eslint-disable-next-line no-empty-pattern -- Playwright exige desestructurar los fixtures.
  bloquear: async ({}, usar) => {
    const soltar: (() => Promise<void>)[] = [];
    await usar(async (nombre) => {
      soltar.push(await tomarBloqueo(nombre));
    });
    for (const s of soltar) await s();
  },
  integraciones: async ({ bloquear }, usar, testInfo) => {
    // Los escenarios de integraciones van de uno en uno: la espera del bloqueo no cuenta.
    testInfo.setTimeout(testInfo.timeout + 180_000);
    await bloquear('integraciones');
    const respaldo = await respaldarIntegraciones();
    try {
      await usar('bloqueadas');
    } finally {
      await restaurarIntegraciones(respaldo);
    }
  },
});

// Los pasos de cada .feature van en esta carpeta, en un archivo con el mismo nombre
// (p. ej. evaluacion-final.ts), e importan Dado, Cuando y Entonces desde aquí.
export const { Given: Dado, When: Cuando, Then: Entonces } = createBdd(test);
