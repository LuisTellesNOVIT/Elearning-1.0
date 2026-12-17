import { expect, test } from '@playwright/test';

const URL_API = process.env.E2E_URL_API ?? 'http://localhost:4000';

test.describe('Humo de la base técnica (T-02 #49)', () => {
  test('la raíz lleva al ingreso, en español con la marca del portal', async ({ page }) => {
    await page.goto('/');
    await expect(page).toHaveURL(/\/ingresar$/);
    await expect(page).toHaveTitle(/Escuela de Prevención/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Bienvenido de nuevo');
    await expect(page.locator('html')).toHaveAttribute('lang', 'es-PE');
    // Sin desborde horizontal (360 px en el proyecto móvil).
    const desborde = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(desborde).toBe(false);
  });

  test('la API responde su estado en /v1/salud', async ({ request }) => {
    const r = await request.get(`${URL_API}/v1/salud`);
    expect(r.status()).toBe(200);
    expect(await r.json()).toMatchObject({ estado: 'ok', servicio: 'novit-learning-api' });
  });
});
