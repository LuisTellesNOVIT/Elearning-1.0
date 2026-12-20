import { expect, type Page, test } from '@playwright/test';
import { tomarBloqueo } from '../casos/bloqueos.js';
import { contrasteMinimo } from '../casos/contraste.js';
import { bd, CLAVE_E2E, correoUnico, crearAndina, crearUsuario } from '../casos/datos.js';
import { iniciarSesionEnNavegador } from '../casos/datos-acceso.js';
import {
  certificarEn,
  correrTarea,
  matriculaAprobada,
  sumarDias,
  sumarMeses,
} from '../casos/datos-certificados.js';
import { crearCursoReporte, hoyLima } from '../casos/datos-reportes.js';

// HU-T08 (#70): Mis certificados, el bloque «Certificados por vencer» de Inicio y la verificación
// pública, en escritorio y en 360 px, sin desborde horizontal y con contraste AA (WCAG 2.1). El
// certificado revocado se ve «Revocado», sin descarga ni vigencia (P-97, #195).

const sinDesborde = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

test.describe('Certificados del trabajador (HU-T08 #70)', () => {
  test.skip(!process.env.DATABASE_URL, 'Necesita DATABASE_URL con la base de pruebas.');

  test('Mis certificados, Inicio y verificación pública', async ({ page }) => {
    test.setTimeout(120_000);
    const a = await crearAndina();
    const norma = await crearUsuario(a.empresa, {
      nombres: 'Norma',
      paterno: 'Quispe',
      email: correoUnico('norma'),
      verificado: true,
      clave: CLAVE_E2E,
    });
    const hoy = hoyLima();
    const sst = await crearCursoReporte(a.empresa, 'Seguridad y Salud en el Trabajo');
    const rcp = await crearCursoReporte(a.empresa, 'Primeros auxilios y RCP');
    const loto = await crearCursoReporte(a.empresa, 'Bloqueo y etiquetado de energías peligrosas');
    const vigente = await certificarEn(
      await matriculaAprobada({ empresa: a.empresa, usuario: norma, curso: sst.id }),
      { estado: 'vigente', emitido: sumarDias(hoy, -30) },
    );
    const vence = sumarDias(hoy, 12);
    const porVencer = await certificarEn(
      await matriculaAprobada({ empresa: a.empresa, usuario: norma, curso: rcp.id }),
      { estado: 'vigente', emitido: sumarMeses(vence, -12), vence },
    );
    const revocado = await certificarEn(
      await matriculaAprobada({ empresa: a.empresa, usuario: norma, curso: loto.id }),
      { estado: 'revocado', emitido: sumarDias(hoy, -90) },
    );
    // El job deja el de RCP por vencer y crea su recertificación.
    await correrTarea([a.empresa]);
    expect((await bd().certificado.findUniqueOrThrow({ where: { id: porVencer.id } })).estado).toBe(
      'por_vencer',
    );

    await iniciarSesionEnNavegador(page, norma);
    await page.goto('/certificados');
    await expect(page.getByRole('heading', { name: 'Mis certificados', level: 1 })).toBeVisible();
    const lista = page.getByRole('list', { name: 'Mis certificados' });
    await expect(lista.getByRole('listitem')).toHaveCount(3);
    const tarjeta = (codigo: string) => page.locator(`[data-certificado="${codigo}"]`);
    await expect(tarjeta(vigente.codigo)).toContainText('Vigente');
    await expect(
      tarjeta(vigente.codigo).getByRole('button', { name: /^Descargar PDF/ }),
    ).toBeVisible();
    // Por vencer: el aviso de recertificación y «Recertificar».
    await expect(page.getByRole('heading', { name: 'Recertificación anual' })).toBeVisible();
    await expect(page.getByText('1 certificado por vencer')).toBeVisible();
    await expect(
      tarjeta(porVencer.codigo).getByRole('link', { name: `Recertificar ${rcp.titulo}` }),
    ).toBeVisible();
    // Revocado: sin descarga, sin enlace de verificación y sin vencimiento.
    await expect(tarjeta(revocado.codigo)).toContainText('Revocado');
    await expect(tarjeta(revocado.codigo).getByRole('button')).toHaveCount(0);
    await expect(tarjeta(revocado.codigo)).not.toContainText('Vence:');
    // «Ver certificado»: el vigente y el por vencer lo tienen; el revocado no (P-177 #430).
    await expect(
      tarjeta(porVencer.codigo).getByRole('button', { name: `Ver certificado de ${rcp.titulo}` }),
    ).toBeVisible();
    await expect(tarjeta(revocado.codigo).getByRole('link')).toHaveCount(0);
    // Sin WhatsApp ni LinkedIn (P-103, punto 7).
    await expect(page.getByText(/WhatsApp|LinkedIn/)).toHaveCount(0);
    expect(await sinDesborde(page)).toBe(true);
    expect(await contrasteMinimo(tarjeta(porVencer.codigo))).toBeGreaterThanOrEqual(4.5);
    expect(
      await contrasteMinimo(
        page.locator('section').filter({ has: page.getByText('Recertificación anual') }),
      ),
    ).toBeGreaterThanOrEqual(4.5);
    // T-88 (#460): «Ver certificado» muestra el PDF emitido y permite exportarlo.
    await tarjeta(vigente.codigo)
      .getByRole('button', { name: `Ver certificado de ${sst.titulo}` })
      .click();
    const visor = page.getByRole('dialog', { name: sst.titulo });
    await expect(visor.getByText('Abriendo tu certificado…')).toHaveCount(0, { timeout: 20_000 });
    await expect(visor.getByRole('alert')).toHaveCount(0);
    await expect(visor.getByRole('img')).toHaveAttribute('aria-label', new RegExp(vigente.codigo));
    expect(await sinDesborde(page)).toBe(true);
    const descarga = page.waitForEvent('download');
    await visor.getByRole('button', { name: 'Exportar a PDF' }).click();
    expect((await descarga).suggestedFilename()).toBe(`Certificado-${vigente.codigo}.pdf`);
    await visor.getByRole('button', { name: 'Cerrar' }).click();
    await expect(visor).toHaveCount(0);

    // Inicio: el bloque «Certificados por vencer» con su fecha y «Recertificar».
    await page.goto('/inicio');
    const bloque = page.locator('section').filter({
      has: page.getByRole('heading', { name: 'Certificados por vencer', level: 2 }),
    });
    await expect(bloque).toContainText(rcp.titulo);
    const fecha = vence.toISOString().slice(0, 10).split('-').reverse().join('/');
    await expect(bloque).toContainText(`Vence el ${fecha}`);
    expect(await contrasteMinimo(bloque)).toBeGreaterThanOrEqual(4.5);
    expect(await sinDesborde(page)).toBe(true);

    // Mis cursos: la tarjeta de RCP es la de recertificación, con «Por vencer · vence el …».
    await page.goto('/mis-cursos');
    const curso = page.locator(`[data-curso="${rcp.id}"]`);
    await expect(curso).toHaveCount(1);
    await expect(curso).toContainText(`Por vencer · vence el ${fecha}`);
    await expect(curso.getByRole('link', { name: `Continuar: ${rcp.titulo}` })).toBeVisible();
    expect(await sinDesborde(page)).toBe(true);

    // Verificación pública, sin sesión. El límite por IP lo comparte con CP-CER-03 y CP-CER-09.
    const soltar = await tomarBloqueo('verificacion-publica');
    try {
      await page.context().clearCookies();
      await page.goto(`/verificar/${vigente.codigo}`);
      await expect(
        page.getByRole('heading', { name: 'Verificación de certificado', level: 1 }),
      ).toBeVisible();
      await expect(page.getByText('Norma Quispe', { exact: true })).toBeVisible();
      await expect(page.getByText('Vigente', { exact: true })).toBeVisible();
      await expect(page.getByText('Plataforma operada por')).toBeVisible();
      expect(await sinDesborde(page)).toBe(true);
      expect(await contrasteMinimo(page.locator('main'))).toBeGreaterThanOrEqual(4.5);
      await page.goto(`/verificar/${revocado.codigo}`);
      await expect(page.getByText('Revocado', { exact: true })).toBeVisible();
      await expect(page.getByText('Vigente hasta')).toHaveCount(0);
      await page.goto('/verificar/FS-SST-2026-00000000');
      await expect(page.getByText(/No encontramos un certificado con este código/)).toBeVisible();
    } finally {
      await soltar();
    }
  });
});
