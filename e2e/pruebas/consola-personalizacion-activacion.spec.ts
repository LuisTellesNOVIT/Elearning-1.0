import { expect, type Page, test } from '@playwright/test';
import { bd, crearAndina } from '../casos/datos.js';
import {
  adminDeAseguradora,
  aseguradoraEnNavegador,
  empresaConPlanilla,
} from '../casos/datos-aseguradora.js';

// T-72 (#413, decisión de NOVIT del 16/12/2026 en #45): Personalización y Activación (solo lectura)
// de una empresa en la consola de clientes, con el admin de aseguradora como actor. CP-ORG-14 y
// CP-ACT-35 ya corren en la suite CP contra la API; aquí se prueban las pantallas de
// /consola/clientes/{id}, en escritorio y en 360 px.

const sinDesborde = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

/** Abre una sección del cliente desde su detalle («Ver más de …»). */
async function abrirDesdeDetalle(page: Page, empresa: string, enlace: string, ruta: string) {
  await page.goto(`/consola/clientes/${empresa}`);
  await page
    .getByRole('navigation', { name: /^Ver más de / })
    .getByRole('link', { name: enlace, exact: true })
    .click();
  await expect(page).toHaveURL(new RegExp(`/consola/clientes/${empresa}/${ruta}(\\?|$)`));
}

test.describe('Consola › Clientes › Personalización y Activación (T-72 #413)', () => {
  test.skip(!process.env.DATABASE_URL, 'Necesita DATABASE_URL con la base de pruebas.');

  test('CP-ORG-14 y RN-ORG-07: el admin de aseguradora cambia la nota mínima y quita el logo, sin subirlo', async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const a = await crearAndina();
    await bd().empresa.update({
      where: { id: a.empresa },
      data: { nota_minima: 14, logo_url: 'logos/andina-e2e.png' },
    });
    const { aseguradora_id } = await bd().empresa.findUniqueOrThrow({ where: { id: a.empresa } });
    const lucia = await adminDeAseguradora(aseguradora_id);

    await aseguradoraEnNavegador(page, lucia);
    await abrirDesdeDetalle(page, a.empresa, 'Personalización', 'personalizacion');
    await expect(page.getByRole('heading', { name: 'Personalización', level: 1 })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Empresa Andina S.A.C.' })).toBeVisible();
    const nota = page.getByLabel('Nota mínima aprobatoria');
    await expect(nota).toHaveValue('14.0', { timeout: 30_000 });
    // P-141 (#269): el admin de aseguradora no sube logos.
    await expect(page.locator('input[type="file"]')).toHaveCount(0);
    await expect(page.getByText('Cambiar logo')).toHaveCount(0);
    expect(await sinDesborde(page)).toBe(true);

    await nota.fill('15.0');
    await page.getByRole('button', { name: 'Quitar logo' }).click();
    const patch = page.waitForResponse(
      (r) => r.request().method() === 'PATCH' && r.url().endsWith(`/v1/empresas/${a.empresa}`),
    );
    await page.getByRole('button', { name: 'Guardar cambios' }).click();
    expect((await patch).status()).toBe(200);
    await expect(page.getByText('Se guardaron los cambios.')).toBeVisible();
    await expect(nota).toHaveValue('15.0');

    const empresa = await bd().empresa.findUniqueOrThrow({ where: { id: a.empresa } });
    expect(Number(empresa.nota_minima)).toBe(15);
    expect(empresa.logo_url).toBeNull();
    const auditoria = await bd().registroAuditoria.findFirst({
      where: { accion: 'empresa.configurar', entidad_id: a.empresa, usuario_id: lucia.id },
      orderBy: { creado_en: 'desc' },
    });
    expect(auditoria).toMatchObject({ empresa_id: a.empresa, entidad: 'empresa' });

    // Una empresa de otra aseguradora no se ve (404 sin revelar que existe).
    const ajena = await crearAndina();
    await page.goto(`/consola/clientes/${ajena.empresa}/personalizacion`);
    await expect(page.getByText('El recurso no existe.').first()).toBeVisible({ timeout: 30_000 });
    await expect(page.getByLabel('Nota mínima aprobatoria')).toHaveCount(0);
  });

  test('CP-ACT-35 y RN-ACT-14: Activación de la empresa en solo lectura con el Reporte SUNAFIL', async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const base = await crearAndina();
    const { aseguradora_id } = await bd().empresa.findUniqueOrThrow({
      where: { id: base.empresa },
    });
    const e = await empresaConPlanilla(aseguradora_id, {
      nombre: 'Constructora Pachacútec S.A.C.',
      total: 5,
      activos: 4,
      emitida: 10,
    });
    const lucia = await adminDeAseguradora(aseguradora_id);

    await aseguradoraEnNavegador(page, lucia);
    await abrirDesdeDetalle(page, e.empresa, 'Activación', 'activacion');
    await expect(page.getByRole('heading', { name: 'Activación', level: 1 })).toBeVisible();
    await expect(
      page.getByRole('heading', { name: 'Constructora Pachacútec S.A.C.' }),
    ).toBeVisible();
    await expect(page.getByText('4 de 5')).toBeVisible({ timeout: 30_000 });
    // Solo lectura: sin modo charla ni recordatorio para copiar.
    await expect(page.getByRole('tab', { name: 'Modo charla' })).toHaveCount(0);
    await expect(
      page.getByRole('button', { name: 'Copiar recordatorio para WhatsApp' }),
    ).toHaveCount(0);
    expect(await sinDesborde(page)).toBe(true);

    // Reporte SUNAFIL en PDF y Excel de la empresa del cliente.
    for (const [boton, extension] of [
      ['Reporte SUNAFIL', 'pdf'],
      ['Excel', 'xlsx'],
    ] as const) {
      const respuesta = page.waitForResponse((r) =>
        r.url().includes('/v1/reportes/cumplimiento-sunafil'),
      );
      const descarga = page.waitForEvent('download');
      await page.getByRole('button', { name: boton, exact: true }).click();
      const r = await respuesta;
      expect(r.status()).toBe(200);
      const url = new URL(r.url());
      expect(url.searchParams.get('empresa_id')).toBe(e.empresa);
      expect(url.searchParams.get('formato')).toBe(extension);
      expect((await descarga).suggestedFilename()).toBe(`reporte-cumplimiento-sst.${extension}`);
    }

    // Planilla sin acciones; solicitudes y kit visibles.
    await page.getByRole('tab', { name: /^Trabajadores/ }).click();
    await expect(page.getByRole('table')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole('button', { name: /Desbloquear|Reenviar enlace/ })).toHaveCount(0);
    await page.getByRole('tab', { name: /^Solicitudes de acceso/ }).click();
    await expect(page.getByText(/Las aprueba o rechaza la empresa desde su portal/)).toBeVisible();
    await expect(page.getByRole('button', { name: /^(Aprobar|Rechazar)$/ })).toHaveCount(0);
    await page.getByRole('tab', { name: 'Kit de arranque' }).click();
    await expect(page.getByRole('heading', { name: 'QR de la empresa' })).toBeVisible({
      timeout: 30_000,
    });

    // CP-ACT-35: una empresa de otra aseguradora no se ve.
    const ajena = await crearAndina();
    await page.goto(`/consola/clientes/${ajena.empresa}/activacion`);
    await expect(page.getByText('El recurso no existe.').first()).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole('tab', { name: 'Resumen' })).toHaveCount(0);
  });
});
