import { expect, type Page, test } from '@playwright/test';
import { tomarBloqueo } from '../casos/bloqueos.js';
import { contrasteMinimo } from '../casos/contraste.js';
import { correoUnico, crearAndina, crearUsuario } from '../casos/datos.js';
import { iniciarSesionEnNavegador } from '../casos/datos-acceso.js';
import { certificarEn, matriculaAprobada, sumarDias } from '../casos/datos-certificados.js';
import { superadminEnNavegador } from '../casos/datos-integraciones.js';
import { crearCursoReporte, hoyLima } from '../casos/datos-reportes.js';

// HU-A09 (#73): pantalla Certificados del admin en escritorio y en 360 px (proyectos «escritorio» y
// «movil-360»), sin desborde horizontal y con contraste AA (WCAG 2.1). Chips por estado, «Descargar
// PDF», «Reenviar», el revocado sin acciones y «Verificar un código» (P-97 #195, P-98 #196).

const sinDesborde = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

test.describe('Certificados del admin (HU-A09 #73)', () => {
  test.skip(!process.env.DATABASE_URL, 'Necesita DATABASE_URL con la base de pruebas.');

  test('lista por estado, descarga, reenvío y verificación de un código', async ({ page }) => {
    test.setTimeout(120_000);
    const a = await crearAndina();
    const hoy = hoyLima();
    const sst = await crearCursoReporte(a.empresa, 'Seguridad y Salud en el Trabajo');
    const loto = await crearCursoReporte(a.empresa, 'Bloqueo y etiquetado de energías peligrosas');
    const norma = await crearUsuario(a.empresa, {
      nombres: 'Norma',
      paterno: 'Quispe',
      sede: a.sedes.lima,
      email: correoUnico('norma'),
      verificado: true,
    });
    const vigente = await certificarEn(
      await matriculaAprobada({ empresa: a.empresa, usuario: norma, curso: sst.id }),
      { estado: 'vigente', emitido: sumarDias(hoy, -30) },
    );
    const revocado = await certificarEn(
      await matriculaAprobada({ empresa: a.empresa, usuario: norma, curso: loto.id }),
      { estado: 'revocado', emitido: sumarDias(hoy, -90) },
    );

    await iniciarSesionEnNavegador(page, a.maria);
    await page.goto('/admin/certificados');
    await expect(page.getByRole('heading', { name: 'Certificados', level: 1 })).toBeVisible();
    const chips = page.getByRole('group', { name: 'Estado' });
    await expect(chips.getByRole('button', { name: 'Todos · 2' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(chips.getByRole('button', { name: 'Revocado · 1' })).toBeVisible();
    const fila = (codigo: string) => page.locator(`tr[data-certificado="${codigo}"]`);
    await expect(fila(vigente.codigo)).toContainText('Norma Quispe');
    await expect(fila(vigente.codigo)).toContainText('Planta Lima');
    await expect(fila(vigente.codigo)).toContainText(`Código ${vigente.codigo}`);
    // Revocado: sin descarga ni reenvío (P-97).
    await expect(fila(revocado.codigo)).toContainText('Revocado');
    await expect(fila(revocado.codigo).getByRole('button')).toHaveCount(0);

    // Descargar PDF.
    const descarga = page.waitForEvent('download');
    await fila(vigente.codigo)
      .getByRole('button', { name: `Descargar PDF del certificado ${vigente.codigo}` })
      .click();
    expect((await descarga).suggestedFilename()).toBe(`Certificado-${vigente.codigo}.pdf`);

    // Reenviar.
    await fila(vigente.codigo)
      .getByRole('button', { name: /^Reenviar el certificado/ })
      .click();
    await expect(page.getByText('Reenviamos el certificado a Norma Quispe.')).toBeVisible();

    // Filtrar por estado.
    await chips.getByRole('button', { name: 'Revocado · 1' }).click();
    await expect(page.locator('tr[data-certificado]')).toHaveCount(1);
    await expect(fila(revocado.codigo)).toBeVisible();

    expect(await sinDesborde(page)).toBe(true);
    // A 360 px los filtros y los chips caben enteros (la tarjeta no los recorta).
    for (const control of [
      page.getByRole('searchbox', { name: 'Buscar por nombre, documento o código' }),
      page.getByRole('combobox', { name: 'Curso' }),
      ...(await chips.getByRole('button').all()),
    ]) {
      await expect(control).toBeInViewport({ ratio: 1 });
    }
    expect(
      await contrasteMinimo(page.getByRole('region', { name: 'Certificados' })),
    ).toBeGreaterThanOrEqual(4.5);

    // «Verificar un código» abre la vista pública en otra pestaña.
    const soltar = await tomarBloqueo('verificacion-publica');
    try {
      await page
        .getByRole('textbox', { name: 'Verificar un código' })
        .fill(vigente.codigo.toLowerCase());
      const nueva = page.context().waitForEvent('page');
      await page.getByRole('button', { name: 'Verificar', exact: true }).click();
      const publica = await nueva;
      await expect(publica).toHaveURL(new RegExp(`/verificar/${vigente.codigo}$`));
      await expect(
        publica.getByRole('heading', { name: 'Verificación de certificado', level: 1 }),
      ).toBeVisible();
      await expect(publica.getByText('Vigente', { exact: true })).toBeVisible();
      await publica.close();
    } finally {
      await soltar();
    }
  });

  // T-71 (#412, decisión #45): la misma lista en Consola › Clientes › Certificados, con «Revocar».
  test('consola: el superadmin revoca con motivo, sin desborde a 360 px', async ({ page }) => {
    test.setTimeout(120_000);
    const a = await crearAndina();
    const hoy = hoyLima();
    const sst = await crearCursoReporte(a.empresa, 'Seguridad y Salud en el Trabajo');
    const norma = await crearUsuario(a.empresa, {
      nombres: 'Norma',
      paterno: 'Quispe',
      sede: a.sedes.lima,
    });
    const vigente = await certificarEn(
      await matriculaAprobada({ empresa: a.empresa, usuario: norma, curso: sst.id }),
      { estado: 'vigente', emitido: sumarDias(hoy, -30) },
    );

    await superadminEnNavegador(page);
    await page.goto(`/consola/clientes/${a.empresa}/certificados`);
    await expect(page.getByRole('heading', { name: 'Certificados', level: 1 })).toBeVisible();
    const fila = page.locator(`tr[data-certificado="${vigente.codigo}"]`);
    await expect(fila).toContainText('Norma Quispe');
    await expect(page.locator('tr[data-certificado]')).toHaveCount(1);
    await expect(page.getByRole('link', { name: '← Volver al cliente' })).toHaveAttribute(
      'href',
      `/consola/clientes/${a.empresa}`,
    );

    await fila.getByRole('button', { name: /^Revocar el certificado/ }).click();
    const motivo = page.getByLabel('Motivo *');
    await expect(motivo).toBeFocused();
    expect(await sinDesborde(page)).toBe(true);
    for (const control of [
      page.getByRole('form', { name: /^Revocar el certificado/ }),
      motivo,
      page.getByRole('button', { name: 'Confirmar revocación' }),
      page.getByRole('button', { name: 'Cancelar' }),
    ]) {
      await expect(control).toBeInViewport({ ratio: 1 });
    }
    expect(
      await contrasteMinimo(page.getByRole('form', { name: /^Revocar el certificado/ })),
    ).toBeGreaterThanOrEqual(4.5);

    await motivo.fill('Emitido por error en la carga');
    await page.getByRole('button', { name: 'Confirmar revocación' }).click();
    await expect(page.getByText(`Revocamos el certificado ${vigente.codigo}.`)).toBeVisible();
    await expect(fila).toContainText('Revocado');
    await expect(fila.getByRole('button')).toHaveCount(0);
    expect(await sinDesborde(page)).toBe(true);
  });
});
