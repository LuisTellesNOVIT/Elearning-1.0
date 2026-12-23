import { expect, test } from '@playwright/test';
import { bd, crearAndina } from '../casos/datos.js';
import { iniciarSesionEnNavegador } from '../casos/datos-acceso.js';
import { trabajadorDe } from '../casos/datos-evaluacion.js';

// T-122 (#536, RN-CUR-11): el video de muestra es la presentación del curso y se reproduce con la web
// instalada. El service worker intentaba guardar cada parte del video (206) y lo cortaba.
test('la presentación de un curso de muestra se reproduce', async ({ page }) => {
  const curso = await bd().curso.findFirstOrThrow({ where: { codigo: 'SST', empresa_id: null } });
  const { empresa } = await crearAndina();
  await iniciarSesionEnNavegador(page, await trabajadorDe(empresa, 'Rosa', 'Prueba'));
  await page.goto(`/cursos/${curso.id}`);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect
    .poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null))
    .toBe(true);
  await page.getByRole('button', { name: 'Ver presentación' }).click();
  const video = page.getByLabel(/^Video de presentación de/);
  await expect
    .poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime), { timeout: 20_000 })
    .toBeGreaterThan(1);
});
