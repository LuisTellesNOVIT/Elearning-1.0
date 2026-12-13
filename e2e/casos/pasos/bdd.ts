import { createBdd, test as base } from 'playwright-bdd';

/**
 * Estado de un escenario que comparten sus pasos (p. ej. los ids de los datos que creó el «Dado»).
 * Cada archivo de pasos define y comprueba la forma de lo que guarda.
 */
export type Mundo = Record<string, unknown>;

export const test = base.extend<{ mundo: Mundo }>({
  // eslint-disable-next-line no-empty-pattern -- Playwright exige desestructurar las fixtures.
  mundo: async ({}, usar) => {
    await usar({});
  },
});

// Los pasos de cada .feature van en esta carpeta, en un archivo con el mismo nombre
// (p. ej. evaluacion-final.ts), e importan Dado, Cuando y Entonces desde aquí.
export const { Given: Dado, When: Cuando, Then: Entonces } = createBdd(test);
