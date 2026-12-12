import { expect, test, type Page } from '@playwright/test';

/**
 * Humo de la marca FeSeguros y del marco de los tres portales (T-09 #56, RN-ORG-07).
 * Corre en escritorio y a 360 px (proyecto movil-360).
 */
const portales = [
  {
    portal: 'trabajador',
    titulo: 'Inicio',
    marca: 'Escuela de Prevención',
    sub: 'Empresa Andina S.A.C.',
  },
  {
    portal: 'admin',
    titulo: 'Tablero de control',
    marca: 'Escuela de Prevención',
    sub: 'Empresa Andina S.A.C.',
  },
  {
    portal: 'consola',
    titulo: 'Clientes',
    marca: 'NOVIT Learning · Consola',
    sub: 'Portal FeSeguros',
  },
] as const;

async function sinDesbordeHorizontal(page: Page) {
  return page.evaluate(
    () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
  );
}

for (const { portal, titulo, marca, sub } of portales) {
  test.describe(`Marco del portal ${portal}`, () => {
    test('RN-ORG-07: lleva la marca FeSeguros, Roboto y el azul #287DA1', async ({ page }) => {
      await page.goto(`/vitrina/${portal}`);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(titulo);
      await expect(page.locator('html')).toHaveAttribute('lang', 'es-PE');

      const boton = page.getByRole('button', { name: 'Ingresar' });
      await expect(boton).toHaveCSS('background-color', 'rgb(40, 125, 161)');
      const fuente = await boton.evaluate((nodo) => getComputedStyle(nodo).fontFamily);
      expect(fuente.startsWith('Roboto')).toBe(true);
      const robotoCargada = await page.evaluate(async () => {
        await document.fonts.ready;
        return document.fonts.check('16px Roboto');
      });
      expect(robotoCargada).toBe(true);
      expect(await sinDesbordeHorizontal(page)).toBe(true);
    });

    test('el menú lateral muestra la marca y se usa con el teclado', async ({ page }, info) => {
      await page.goto(`/vitrina/${portal}`);
      const lateral = page.getByRole('complementary', { name: 'Menú del portal' });
      const botonMenu = page.getByRole('button', { name: 'Menú' });

      if (info.project.name === 'movil-360') {
        await expect(lateral).toBeHidden();
        await botonMenu.focus();
        await page.keyboard.press('Enter');
        await expect(lateral).toBeVisible();
        await expect(page.getByRole('button', { name: 'Cerrar menú' })).toHaveAttribute(
          'aria-expanded',
          'true',
        );
        // El foco entra al menú y Shift+Tab desde la primera opción va a la última.
        const enlaces = lateral.getByRole('link');
        await expect(enlaces.first()).toBeFocused();
        await page.keyboard.press('Shift+Tab');
        await expect(enlaces.last()).toBeFocused();
      } else {
        await expect(botonMenu).toBeHidden();
      }

      const logo = lateral.getByRole('img', { name: 'FeSeguros' });
      await expect(logo).toBeVisible();
      expect(await logo.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
      await expect(lateral.getByText(marca, { exact: true })).toBeVisible();
      await expect(lateral.getByText(sub, { exact: true })).toBeVisible();
      await expect(lateral.getByText('Plataforma operada por NOVIT Learning')).toBeVisible();

      const actual = lateral.locator('a[aria-current="page"]');
      await expect(actual).toHaveCount(1);
      await expect(actual).toHaveCSS('color', 'rgb(31, 98, 131)');

      if (info.project.name === 'movil-360') {
        await page.keyboard.press('Escape');
        await expect(lateral).toBeHidden();
        await expect(page.getByRole('button', { name: 'Menú' })).toBeFocused();
      }
      expect(await sinDesbordeHorizontal(page)).toBe(true);
    });

    test('«Saltar al contenido» es lo primero del teclado y lleva a main', async ({ page }) => {
      await page.goto(`/vitrina/${portal}`);
      await page.keyboard.press('Tab');
      const saltar = page.getByRole('link', { name: 'Saltar al contenido' });
      await expect(saltar).toBeFocused();
      await expect(saltar).toBeInViewport();
      await page.keyboard.press('Enter');
      await expect(page.getByRole('main')).toBeFocused();
    });
  });
}

test('el trabajador tiene menú inferior solo en el celular', async ({ page }, info) => {
  await page.goto('/vitrina/trabajador');
  const inferior = page.getByRole('navigation', { name: 'Menú inferior' });
  if (info.project.name === 'movil-360') {
    await expect(inferior).toBeVisible();
    await expect(inferior.getByRole('link')).toHaveText([
      'Inicio',
      'Cursos',
      'Comunidad',
      'Perfil',
    ]);
  } else {
    await expect(inferior).toBeHidden();
  }
});
