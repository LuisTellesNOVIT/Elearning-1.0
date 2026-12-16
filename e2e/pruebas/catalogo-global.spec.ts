import { expect, type Page, test } from '@playwright/test';
import { bd } from '../casos/datos.js';
import { superadminEnNavegador } from '../casos/datos-integraciones.js';

// HU-S02 (#91): Consola › Catálogo global en escritorio y en 360 px. La lista, el editor, el banco y
// la evaluación de un curso general abren sin desbordar el ancho. CP-CUR-15 a 17 están en casos/pasos.

const sinDesborde = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

test.describe('Catálogo global (HU-S02 #91)', () => {
  test.skip(!process.env.DATABASE_URL, 'Necesita DATABASE_URL con la base de pruebas.');

  test('el superadmin abre la lista y las pantallas de un curso general', async ({ page }) => {
    const general = await bd().curso.findFirst({
      where: { empresa_id: null, eliminado_en: null, banco: { isNot: null } },
      orderBy: { creado_en: 'asc' },
    });
    await superadminEnNavegador(page);
    await page.goto('/consola/catalogo-global');
    await expect(page.getByRole('heading', { level: 1, name: 'Catálogo global' })).toBeVisible({
      timeout: 30_000,
    });
    await expect(page.getByRole('button', { name: '+ Crear curso' })).toBeVisible();
    if (general === null) return;
    await expect(page.getByRole('table', { name: 'Cursos del catálogo global' })).toBeVisible();
    expect(await sinDesborde(page)).toBe(true);

    await page.goto(`/consola/catalogo-global/${general.id}`);
    await expect(page.getByRole('link', { name: '← Catálogo global' })).toBeVisible({
      timeout: 30_000,
    });
    await expect(page.getByRole('link', { name: 'Editar banco de preguntas →' })).toBeVisible();
    expect(await sinDesborde(page)).toBe(true);

    await page.getByRole('link', { name: 'Editar banco de preguntas →' }).click();
    await expect(page.getByRole('navigation', { name: 'Bancos por curso' })).toBeVisible({
      timeout: 30_000,
    });
    expect(await sinDesborde(page)).toBe(true);

    await page.goto(`/consola/catalogo-global/${general.id}/evaluacion`);
    await expect(page.getByRole('link', { name: '← Editor del curso' })).toBeVisible({
      timeout: 30_000,
    });
    await expect(
      page.getByText(
        'Este cambio aplica a todas las empresas. Quien ya está cursando conserva su versión.',
      ),
    ).toBeVisible();
    expect(await sinDesborde(page)).toBe(true);
  });
});
