import { expect, type Page, test } from '@playwright/test';
import { bd, crearAndina } from '../casos/datos.js';
import { iniciarSesionEnNavegador } from '../casos/datos-acceso.js';
import {
  abrirPersonalizacion,
  elegirLogo,
  guardarCambios,
  pngReal,
} from '../casos/datos-personalizacion.js';

// HU-A13 · Personalización (#83) en escritorio y en 360 px. Cubre la parte de CP-ORG-13 que no
// depende de la activación por DNI (HU-T14 #77, P-141 #269): los cuatro archivos rechazados con su
// mensaje, el PNG de 300 × 120 que se guarda y se ve a la derecha del logo de FeSeguros con una URL
// firmada de 15 minutos, y «Quitar logo».

const sinDesborde = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

const errorDelLogo = (page: Page) => page.locator('.fs-campo__error[role="alert"]');

test.describe('Personalización del portal (HU-A13 #83)', () => {
  test.skip(!process.env.DATABASE_URL, 'Necesita DATABASE_URL con la base de pruebas.');

  test('CP-ORG-13 (sin la activación): formato, peso y medidas del logo; el bueno se ve en la cabecera', async ({
    page,
  }) => {
    const andina = await crearAndina();
    await iniciarSesionEnNavegador(page, andina.maria);
    await abrirPersonalizacion(page);
    await expect(page.getByRole('heading', { name: 'Identidad del portal' })).toBeVisible();
    expect(await sinDesborde(page)).toBe(true);

    // SVG y PNG de 1.2 MB: los frena el navegador con el mismo texto que la API.
    const input = page.getByLabel('Logo de la empresa');
    await input.setInputFiles({
      name: 'logo.svg',
      mimeType: 'image/svg+xml',
      buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'),
    });
    await expect(errorDelLogo(page)).toHaveText('Sube un PNG, JPG o WebP.');
    await input.setInputFiles({
      name: 'logo.png',
      mimeType: 'image/png',
      buffer: pngReal(300, 120, Math.round(1.2 * 1024 * 1024)),
    });
    await expect(errorDelLogo(page)).toHaveText('El logo debe pesar hasta 1 MB.');

    // 40 × 40 px y un PDF con nombre .png: los rechaza la API al confirmar (422).
    expect(
      await elegirLogo(page, { name: 'chico.png', mimeType: 'image/png', buffer: pngReal(40, 40) }),
    ).toBe(422);
    await expect(errorDelLogo(page)).toHaveText(
      'El logo debe medir entre 64 y 2,000 píxeles por lado.',
    );
    expect(
      await elegirLogo(page, {
        name: 'falso.png',
        mimeType: 'image/png',
        buffer: Buffer.from('%PDF-1.7\n1 0 obj\n<<>>\nendobj\n'),
      }),
    ).toBe(422);
    await expect(errorDelLogo(page)).toHaveText('Sube un PNG, JPG o WebP.');
    expect(
      (await bd().empresa.findUniqueOrThrow({ where: { id: andina.empresa } })).logo_url,
    ).toBeNull();

    // PNG de 300 × 120 px y unos 200 KB: se guarda.
    expect(
      await elegirLogo(page, {
        name: 'logo-andina.png',
        mimeType: 'image/png',
        buffer: pngReal(300, 120, 200 * 1024),
      }),
    ).toBe(200);
    await expect(
      page.getByTestId('vista-previa-marca').getByRole('img', { name: /Logo de/ }),
    ).toBeVisible();
    expect(await guardarCambios(page)).toBe(200);
    await expect(page.getByText('Se guardaron los cambios.')).toBeVisible();

    // En la cabecera (tras recargar, con la sesión): URL firmada que vence a los 15 minutos.
    await page.reload();
    await expect(page.getByLabel('Nota mínima aprobatoria')).toBeVisible();
    if ((page.viewportSize()?.width ?? 1280) < 768) {
      await page.getByRole('button', { name: 'Menú', exact: true }).click();
    }
    const marca = page.locator('.fs-marca').filter({ visible: true }).first();
    // T-100 (#489): el logo de la empresa va en el cuadro de la ficha, bajo el de FeSeguros.
    const logo = marca
      .locator('.fs-marca__cuadro')
      .getByRole('img', { name: 'Logo de Empresa Andina S.A.C.' });
    await expect(logo).toBeVisible();
    await expect.poll(() => logo.evaluate((i) => (i as HTMLImageElement).naturalWidth)).toBe(300);
    const fe = await marca.locator('img.fs-logo').boundingBox();
    const propio = await logo.boundingBox();
    expect(propio && fe && propio.y >= fe.y + fe.height).toBe(true);
    expect(propio && fe && propio.height < fe.height).toBe(true);
    const enlace = new URL((await logo.getAttribute('src')) ?? '');
    const vence = Number(enlace.searchParams.get('expira')) - Date.now() / 1000;
    expect(vence).toBeGreaterThan(14 * 60);
    expect(vence).toBeLessThanOrEqual(15 * 60 + 5);
    expect(enlace.searchParams.get('firma')).toBeTruthy();
    if ((page.viewportSize()?.width ?? 1280) < 768) await page.keyboard.press('Escape');

    // «Quitar logo» lo deja vacío.
    await page.getByRole('button', { name: 'Quitar logo' }).click();
    expect(await guardarCambios(page)).toBe(200);
    expect(
      (await bd().empresa.findUniqueOrThrow({ where: { id: andina.empresa } })).logo_url,
    ).toBeNull();
    expect(await sinDesborde(page)).toBe(true);
  });
});
