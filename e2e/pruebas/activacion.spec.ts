import { expect, type Page, test } from '@playwright/test';
import {
  codigoDe,
  crearEmpresaConEnlace,
  crearPrematriculado,
  PIN,
  PIN_NUEVO,
} from '../casos/datos-activacion.js';
import { correoUnico } from '../casos/datos.js';

// HU-T14 · Autoactivación por DNI y «Olvidé mi PIN» (#77), hallazgo M2 de la revisión de la etapa 3
// (#96, T-45 #308). Corre en escritorio y a 360 px (proyecto movil-360): los 5 pasos de /a/{codigo}
// y /olvide-mi-pin sin desborde horizontal, y la activación de punta a punta en menos de un minuto
// (criterio de aceptación de HU-T14).

const sinDesborde = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

async function pasoSinDesborde(page: Page, titulo: string | RegExp): Promise<void> {
  await expect(page.getByRole('heading', { name: titulo })).toBeVisible();
  expect(await sinDesborde(page), String(titulo)).toBe(true);
}

test.describe('Activación por DNI y «Olvidé mi PIN» (HU-T14 #77)', () => {
  test.skip(!process.env.DATABASE_URL, 'Necesita DATABASE_URL con la base de pruebas.');

  test('CP-ACT-03 y CP-ACT-27: /a/{codigo} en 5 pasos y /olvide-mi-pin, sin desborde y en menos de un minuto', async ({
    page,
  }, info) => {
    test.setTimeout(120_000);
    const e = await crearEmpresaConEnlace();
    const juan = await crearPrematriculado(e);
    const email = correoUnico('juan.quispe');
    if (info.project.name === 'movil-360') {
      expect(page.viewportSize()?.width).toBe(360);
    }

    const inicio = Date.now();
    await page.goto(`/a/${e.codigo}?o=qr_constancia`);
    // 1 · DNI
    await pasoSinDesborde(page, /Activa tu cuenta/);
    await page.getByLabel('Número de DNI').fill(juan.documento);
    await page.getByRole('button', { name: 'Continuar' }).click();
    // 2 · ¿Eres tú?
    await pasoSinDesborde(page, '¿Eres tú?');
    await expect(page.getByText('JUAN A. Q. M.')).toBeVisible();
    await page.getByRole('button', { name: 'Sí, soy yo' }).click();
    // 3 · Segundo apellido
    await pasoSinDesborde(page, 'Confirma tu identidad');
    await page.getByLabel('Segundo apellido').fill('mamani');
    await page.getByRole('button', { name: 'Continuar' }).click();
    // 4 · Correo y código
    await pasoSinDesborde(page, 'Tu correo');
    await page.getByLabel('Correo electrónico').fill(email);
    await page.getByRole('button', { name: 'Enviarme el código' }).click();
    await pasoSinDesborde(page, 'Ingresa el código');
    await page.getByLabel('Código de 6 dígitos').fill(await codigoDe(email));
    await page.getByRole('button', { name: 'Verificar' }).click();
    // 5 · PIN
    await pasoSinDesborde(page, 'Crea tu PIN');
    await page.getByLabel('PIN de 6 dígitos').fill(PIN);
    await page.getByLabel('Repite tu PIN').fill(PIN);
    await page.getByLabel('Acepto la política de privacidad').check();
    await page.getByRole('button', { name: 'Activar mi cuenta' }).click();
    await pasoSinDesborde(page, '¡Listo!');
    expect(Date.now() - inicio).toBeLessThan(60_000);

    // «Olvidé mi PIN» con el correo verificado en la activación (RN-ACT-07, P-123 #222).
    await page.context().clearCookies();
    await page.goto('/olvide-mi-pin');
    await pasoSinDesborde(page, 'Olvidé mi PIN');
    await page.getByLabel('Número de documento').fill(juan.documento);
    await page.getByRole('button', { name: 'Enviarme un código' }).click();
    await expect(page.getByLabel('Código de 6 dígitos')).toBeVisible();
    expect(await sinDesborde(page)).toBe(true);
    await page.getByLabel('Código de 6 dígitos').fill(await codigoDe(email, 2));
    await page.getByLabel('PIN nuevo de 6 dígitos').fill(PIN_NUEVO);
    await page.getByLabel('Repite tu PIN').fill(PIN_NUEVO);
    await page.getByRole('button', { name: 'Guardar mi PIN nuevo' }).click();
    await pasoSinDesborde(page, 'Listo, tu PIN cambió');
  });
});
