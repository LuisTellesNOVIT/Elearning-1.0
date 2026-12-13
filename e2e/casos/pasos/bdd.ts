import { createBdd, test as base } from 'playwright-bdd';

/**
 * Estado de un escenario que comparten sus pasos (#59): cada escenario recibe uno nuevo y vacío.
 */
export const test = base.extend<{ contexto: Map<string, unknown> }>({
  // eslint-disable-next-line no-empty-pattern -- Playwright exige desestructurar los fixtures.
  contexto: async ({}, usar) => {
    await usar(new Map());
  },
});

// Los pasos de cada .feature van en esta carpeta, en un archivo con el mismo nombre
// (p. ej. evaluacion-final.ts), e importan Dado, Cuando y Entonces desde aquí.
export const { Given: Dado, When: Cuando, Then: Entonces } = createBdd(test);
