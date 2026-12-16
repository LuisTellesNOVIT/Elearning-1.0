import { expect, type Page, test } from '@playwright/test';
import { bd } from '../casos/datos.js';
import { superadminEnNavegador } from '../casos/datos-integraciones.js';

// HU-S03 (#92): Consola › Leads y el formulario público en escritorio y en 360 px. La bandeja, el
// detalle y el formulario abren sin desbordar el ancho. CP-LEA-01 a 11 están en casos/pasos/leads.ts.

const sinDesborde = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

test.describe('Leads (HU-S03 #92)', () => {
  test.skip(!process.env.DATABASE_URL, 'Necesita DATABASE_URL con la base de pruebas.');

  test('el superadmin abre la bandeja y el detalle de un lead', async ({ page }) => {
    const lead = await bd().lead.findFirst({ orderBy: { creado_en: 'desc' } });
    await superadminEnNavegador(page);
    await page.goto('/consola/leads');
    await expect(page.getByRole('heading', { level: 1, name: 'Leads' })).toBeVisible({
      timeout: 30_000,
    });
    await expect(page.getByRole('heading', { name: 'Indicadores' })).toBeAttached();
    await expect(page.getByRole('button', { name: 'Exportar CSV' })).toBeVisible();
    if (lead === null) return;
    await expect(page.getByRole('table', { name: 'Leads recibidos' })).toBeVisible();
    expect(await sinDesborde(page)).toBe(true);

    await page.goto(`/consola/leads/${lead.id}`);
    await expect(page.getByRole('link', { name: /Contactar por WhatsApp/ })).toBeVisible({
      timeout: 30_000,
    });
    await expect(page.getByRole('heading', { name: 'Notas del asesor' })).toBeVisible();
    expect(await sinDesborde(page)).toBe(true);
  });

  test('el formulario público abre sin sesión', async ({ page }) => {
    await page.goto('/formulario-leads');
    await expect(page.getByRole('button', { name: 'Enviar' })).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole('img', { name: /FeSeguros/ })).toBeVisible();
    expect(await sinDesborde(page)).toBe(true);
  });
});
