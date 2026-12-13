import { createBdd, test as base } from 'playwright-bdd';
import { tomarBloqueo } from '../bloqueos.js';

/**
 * Estado de un escenario que comparten sus pasos (p. ej. los ids de los datos que creó el «Dado»).
 * Cada archivo de pasos define y comprueba la forma de lo que guarda.
 */
export type Mundo = Record<string, unknown>;

/**
 * Fixtures que comparten los pasos:
 * - `mundo` (#60) y `contexto` (#59): estado de un escenario; cada uno empieza vacío.
 * - `bloquear`: toma un bloqueo entre procesos que se suelta al terminar el escenario.
 */
export const test = base.extend<{
  mundo: Mundo;
  contexto: Map<string, unknown>;
  bloquear: (nombre: string) => Promise<void>;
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
});

// Los pasos de cada .feature van en esta carpeta, en un archivo con el mismo nombre
// (p. ej. evaluacion-final.ts), e importan Dado, Cuando y Entonces desde aquí.
export const { Given: Dado, When: Cuando, Then: Entonces } = createBdd(test);
