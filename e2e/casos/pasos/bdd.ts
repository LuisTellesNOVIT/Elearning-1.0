import { createBdd } from 'playwright-bdd';

// Los pasos de cada .feature van en esta carpeta, en un archivo con el mismo nombre
// (p. ej. evaluacion-final.ts), e importan Dado, Cuando y Entonces desde aquí.
export const { Given: Dado, When: Cuando, Then: Entonces } = createBdd();
