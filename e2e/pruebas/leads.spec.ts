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
    await superadminEnNavegador(page, lead?.aseguradora_id);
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

  test('T-161 (#603): la landing cotiza en dos pasos, llega a Leads y abre la plataforma', async ({
    page,
  }) => {
    // La base de pruebas puede tener más de una aseguradora activa: se elige la primera (FeSeguros).
    const { id } = await bd().aseguradora.findFirstOrThrow({ orderBy: { creado_en: 'asc' } });
    await page.goto(`/feseguros?aseguradora=${id}`);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('SCTR para tu empresa');
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
    expect(await sinDesborde(page)).toBe(true);

    // Sin NEXT_PUBLIC_LEADS_PRIVACIDAD_URL no hay enlace roto en el pie.
    for (const a of await page.locator('footer a').all()) {
      expect(await a.getAttribute('href')).toMatch(/^(#|\/|https:\/\/)/);
    }

    const formulario = page.getByRole('form', { name: 'Cotización para mi empresa' });
    await formulario.getByLabel('RUC de tu empresa').fill('20123');
    await formulario.getByLabel('Celular').fill('987654321');
    await formulario.getByRole('button', { name: 'Quiero cotizar' }).click();
    await expect(formulario.getByLabel('Correo')).toBeHidden();
    await formulario.getByLabel('RUC de tu empresa').fill('20512345671');
    await formulario.getByRole('button', { name: 'Quiero cotizar' }).click();
    const empresa = `Landing ${Date.now()}`;
    await formulario.getByRole('textbox', { name: /^Empresa/ }).fill(empresa);
    await formulario.getByLabel('Nombre y apellido').fill('Rosa Medina');
    await formulario.getByLabel('Correo').fill('rosa.medina@novit.test');
    await formulario.getByLabel('N.º de trabajadores').selectOption({ index: 2 });
    await formulario.getByLabel('Acepto la política de privacidad').check();
    await formulario.getByLabel(/No soy un robot/).check();
    expect(await sinDesborde(page)).toBe(true);
    await formulario.getByRole('button', { name: 'Enviar mi solicitud' }).click();
    await expect(page.getByText('Un asesor de FeSeguros te contactará pronto')).toBeVisible();
    const lead = await bd().lead.findFirstOrThrow({ where: { empresa_nombre: empresa } });
    expect(lead).toMatchObject({
      ruc: '20512345671',
      celular: '987654321',
      mensaje: 'Le interesa: SCTR, Escuela de Prevención.',
    });

    // Sin sesión, los cursos pasan por Ingresar.
    await page.getByRole('link', { name: 'Trabajos en altura' }).click();
    await expect(page).toHaveURL(/\/ingresar/);
  });
});
