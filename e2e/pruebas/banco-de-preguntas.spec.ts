import { expect, test } from '@playwright/test';
import { crearAndina } from '../casos/datos.js';
import { contrasteMinimo } from '../casos/contraste.js';
import { iniciarSesionEnNavegador } from '../casos/datos-acceso.js';
import {
  crearCursoConBanco,
  plantillaBancoConFilas,
  preguntasNumeradas,
  SEIS_FILAS,
} from '../casos/datos-banco.js';

// HU-A04 (#68): la pantalla Banco de preguntas, en escritorio y en 360 px, sin desborde horizontal.
test.describe('Banco de preguntas (HU-A04 #68)', () => {
  test.skip(!process.env.DATABASE_URL, 'Necesita DATABASE_URL con la base de pruebas.');

  test('lista los bancos, las preguntas, el formulario y la vista previa', async ({ page }) => {
    const andina = await crearAndina();
    await crearCursoConBanco({
      empresa: andina.empresa,
      titulo: 'Riesgo eléctrico y bloqueo LOTO',
      sorteo: 5,
      preguntas: [{ enunciado: '¿Qué significa LOTO?' }, ...preguntasNumeradas(6, 'Pregunta LOTO')],
    });
    await crearCursoConBanco({
      empresa: andina.empresa,
      titulo: 'Trabajos en altura',
      sorteo: 10,
      preguntas: preguntasNumeradas(7, 'Pregunta de altura'),
    });
    await iniciarSesionEnNavegador(page, andina.maria);
    await page.goto('/admin/banco-de-preguntas');
    const sinDesborde = () =>
      page.evaluate(
        () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
      );

    await expect(page.getByRole('heading', { name: 'Banco de preguntas', level: 1 })).toBeVisible();
    const bancos = page.getByRole('navigation', { name: 'Bancos por curso' });
    await expect(bancos.getByText('7 preguntas · usado en 1 evaluación')).toHaveCount(2);
    await expect(bancos.getByText('⚠ Faltan preguntas para el sorteo')).toHaveCount(1);
    await bancos.getByRole('button', { name: /Riesgo eléctrico/ }).click();
    // WCAG 1.4.3 (#185, B1): el detalle del banco activo llega a 4.5:1 sobre el fondo resaltado.
    await expect
      .poll(() => contrasteMinimo(bancos.getByRole('button', { name: /Riesgo eléctrico/ })))
      .toBeGreaterThanOrEqual(4.5);
    // También con el aviso «⚠ Faltan preguntas para el sorteo» en el banco activo.
    await bancos.getByRole('button', { name: /Trabajos en altura/ }).click();
    await expect
      .poll(() => contrasteMinimo(bancos.getByRole('button', { name: /Trabajos en altura/ })))
      .toBeGreaterThanOrEqual(4.5);
    await bancos.getByRole('button', { name: /Riesgo eléctrico/ }).click();
    await expect(page.getByText('Cada intento sortea 5 de estas 7 preguntas')).toBeVisible();
    await page.getByRole('button', { name: '¿Qué significa LOTO?' }).click();
    await expect(page.getByText('✓ Correcta')).toBeVisible();
    expect(await sinDesborde()).toBe(true);

    await page.getByRole('button', { name: '+ Nueva pregunta' }).click();
    await expect(
      page.getByRole('heading', { name: 'Nueva pregunta para Riesgo eléctrico y bloqueo LOTO' }),
    ).toBeVisible();
    expect(await sinDesborde()).toBe(true);
    await page.getByRole('button', { name: 'Cancelar' }).click();

    await page.getByRole('button', { name: '⬆ Importar desde Excel' }).click();
    await page.locator('input[type="file"]').setInputFiles({
      name: 'preguntas-loto.xlsx',
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      buffer: await plantillaBancoConFilas(SEIS_FILAS),
    });
    await expect(page.getByRole('table', { name: 'Vista previa de la importación' })).toBeVisible({
      timeout: 30_000,
    });
    expect(await sinDesborde()).toBe(true);
    await page.getByRole('button', { name: 'Cancelar' }).click();
    await expect(page.getByRole('table')).toHaveCount(0);
  });
});
