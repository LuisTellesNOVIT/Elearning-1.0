import { expect, type Page, test } from '@playwright/test';
import { contrasteMinimo } from '../casos/contraste.js';
import { crearAndina } from '../casos/datos.js';
import { iniciarSesionEnNavegador } from '../casos/datos-acceso.js';
import { certificarEn, matriculaAprobada, sumarDias } from '../casos/datos-certificados.js';
import { trabajadorDe } from '../casos/datos-evaluacion.js';
import { darInsignia, darPuntos } from '../casos/datos-logros.js';
import { crearCursoReporte, hoyLima } from '../casos/datos-reportes.js';

// HU-T10 (#88): Logros y Mi rendimiento del trabajador en escritorio y en 360 px, sin desborde
// horizontal y con contraste AA (WCAG 2.1) en la cabecera de nivel y en las insignias.

const sinDesborde = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

test.describe('Logros y Mi rendimiento (HU-T10 #88)', () => {
  test.skip(!process.env.DATABASE_URL, 'Necesita DATABASE_URL con la base de pruebas.');

  test('Logros y Mi rendimiento en escritorio y en 360 px', async ({ page }) => {
    test.setTimeout(120_000);
    const a = await crearAndina();
    const norma = await trabajadorDe(a.empresa, 'Norma', 'Quispe');
    await darPuntos(norma, 'curso_aprobado', 200, 6);
    await darPuntos(norma, 'leccion', 50, 3);
    await darInsignia(norma, 'primer_certificado');
    const sst = await crearCursoReporte(a.empresa, 'Seguridad y Salud en el Trabajo');
    const matricula = await matriculaAprobada({
      empresa: a.empresa,
      usuario: norma,
      curso: sst.id,
      nota: 17,
    });
    await certificarEn(matricula, { estado: 'vigente', emitido: sumarDias(hoyLima(), -10) });

    await iniciarSesionEnNavegador(page, norma);
    for (const ancho of [1280, 360]) {
      await page.setViewportSize({ width: ancho, height: 800 });
      await page.goto('/logros');
      await expect(page.getByRole('heading', { name: 'Logros', level: 1 })).toBeVisible();
      // 1,350 puntos: N4 «Prevencionista», 250 para el N5 (RN-LOG-05).
      await expect(
        page.getByRole('heading', { name: 'Nivel 4 · Prevencionista', level: 2 }),
      ).toBeVisible();
      await expect(page.locator('[data-prueba="puntos"]')).toContainText('1,350 puntos');
      await expect(
        page.getByRole('heading', { name: 'Insignias · 1 de 9 obtenidas', level: 2 }),
      ).toBeVisible();
      await expect(page.locator('[data-insignia="primer_certificado"]')).toContainText(
        'Obtenida el',
      );
      await expect(page.getByRole('heading', { name: 'Cómo ganar puntos' })).toBeVisible();
      expect(await sinDesborde(page)).toBe(true);
      expect(
        await contrasteMinimo(
          page.locator('section').filter({ has: page.locator('[data-prueba="puntos"]') }),
        ),
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        await contrasteMinimo(page.getByRole('list', { name: 'Insignias' })),
      ).toBeGreaterThanOrEqual(4.5);

      await page.goto('/mi-rendimiento');
      await expect(page.getByRole('heading', { name: 'Mi rendimiento', level: 1 })).toBeVisible();
      await expect(page.locator(`[data-curso="${sst.titulo}"]`)).toContainText('17');
      await expect(page.getByRole('heading', { name: 'Horas por mes' })).toBeVisible();
      expect(await sinDesborde(page)).toBe(true);
      expect(await contrasteMinimo(page.locator('main'))).toBeGreaterThanOrEqual(4.5);
      // T-88 (#460): cada indicador abre su detalle con el sustento por curso.
      await page.getByRole('button', { name: /^Promedio de notas/ }).click();
      const detalle = page.getByRole('dialog', { name: 'Promedio de notas' });
      await expect(
        detalle.getByRole('list', { name: 'Sustento de Promedio de notas' }),
      ).toContainText(sst.titulo);
      expect(await contrasteMinimo(detalle)).toBeGreaterThanOrEqual(4.5);
      await detalle.getByRole('button', { name: 'Cerrar' }).click();
      await expect(detalle).toHaveCount(0);
    }
  });
});
