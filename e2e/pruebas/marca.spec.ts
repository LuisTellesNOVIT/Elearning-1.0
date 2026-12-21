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
      const botonMenu = page.getByRole('button', { name: 'Menú', exact: true });

      if (info.project.name === 'movil-360') {
        await expect(lateral).toBeHidden();
        await botonMenu.focus();
        await page.keyboard.press('Enter');
        await expect(lateral).toBeVisible();
        // Mientras el menú está abierto, el fondo (con el botón Menú) queda inert.
        await expect(page.locator('.fs-marco__boton-menu')).toHaveAttribute(
          'aria-expanded',
          'true',
        );
        await expect(page.locator('.fs-marco__principal')).toHaveAttribute('inert', '');
        // El foco entra al menú; Shift+Tab va a «Cerrar menú» y luego a la última opción.
        const enlaces = lateral.getByRole('link');
        await expect(enlaces.first()).toBeFocused();
        await page.keyboard.press('Shift+Tab');
        await expect(lateral.getByRole('button', { name: 'Cerrar menú' })).toBeFocused();
        await page.keyboard.press('Shift+Tab');
        await expect(enlaces.last()).toBeFocused();
      } else {
        await expect(botonMenu).toBeHidden();
      }

      // T-92 (#470): el menú lateral va en azul noche con el logo blanco, en carga diferida.
      const logo = lateral.getByRole('img', { name: 'FeSeguros' });
      await expect(logo).toBeVisible();
      await expect(logo).toHaveAttribute('src', /feseguros-logo-blanco/);
      await expect
        .poll(() => logo.evaluate((img: HTMLImageElement) => img.naturalWidth))
        .toBeGreaterThan(0);
      await expect(lateral).toHaveCSS('background-color', 'rgb(11, 42, 58)');
      await expect(lateral.getByText(marca, { exact: true })).toBeVisible();
      await expect(lateral.getByText(sub, { exact: true })).toBeVisible();
      await expect(lateral.getByText('Plataforma operada por NOVIT Learning')).toBeVisible();

      // La opción actual: texto blanco sobre el azul FeSeguros (4.63:1).
      const actual = lateral.locator('a[aria-current="page"]');
      await expect(actual).toHaveCount(1);
      await expect(actual).toHaveCSS('color', 'rgb(255, 255, 255)');
      await expect(actual).toHaveCSS('background-color', 'rgb(40, 125, 161)');

      if (info.project.name === 'movil-360') {
        await page.keyboard.press('Escape');
        await expect(lateral).toBeHidden();
        await expect(page.getByRole('button', { name: 'Menú', exact: true })).toBeFocused();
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

test('B2: al pasar a escritorio con el menú abierto, se cierra y libera el foco', async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'movil-360', 'Parte del ancho del celular');
  await page.goto('/vitrina/admin');
  const lateral = page.getByRole('complementary', { name: 'Menú del portal' });
  await page.getByRole('button', { name: 'Menú', exact: true }).click();
  await expect(lateral).toHaveAttribute('data-abierto', 'true');

  await page.setViewportSize({ width: 1024, height: 740 });
  await expect(lateral).toHaveAttribute('data-abierto', 'false');
  await expect(page.locator('.fs-marco__principal')).not.toHaveAttribute('inert', '');
  // Sin atrapado: desde la última opción, Tab sale del menú lateral.
  await lateral.getByRole('link').last().focus();
  await page.keyboard.press('Tab');
  expect(await lateral.evaluate((nodo) => nodo.contains(document.activeElement))).toBe(false);
});

test('T-92 (#470): el trabajador tiene menú inferior con «Más» solo en el celular', async ({
  page,
}, info) => {
  await page.goto('/vitrina/trabajador');
  const inferior = page.getByRole('navigation', { name: 'Menú inferior' });
  if (info.project.name === 'movil-360') {
    await expect(inferior).toBeVisible();
    await expect(inferior.getByRole('link')).toHaveText([
      'Inicio',
      'Cursos',
      'Catálogo',
      'Certificados',
    ]);
    const mas = inferior.getByRole('button', { name: 'Más' });
    await expect(mas).toHaveAttribute('aria-expanded', 'false');
    await mas.click();
    await expect(inferior.getByRole('link')).toHaveText([
      'Inicio',
      'Cursos',
      'Catálogo',
      'Certificados',
      'Comunidades',
      'Logros',
      'Rutas',
      'Mi rendimiento',
      'Perfil',
    ]);
    await expect(inferior.getByRole('link', { name: 'Comunidades' })).toBeFocused();
    expect(await sinDesbordeHorizontal(page)).toBe(true);
    await page.keyboard.press('Escape');
    await expect(mas).toHaveAttribute('aria-expanded', 'false');
    await expect(mas).toBeFocused();
  } else {
    await expect(inferior).toBeHidden();
  }
});

test('T-92 (#470): el menú del admin se agrupa en Resumen, Personas, Formación, Seguimiento y Empresa', async ({
  page,
}, info) => {
  await page.goto('/vitrina/admin');
  if (info.project.name === 'movil-360') {
    await page.getByRole('button', { name: 'Menú', exact: true }).click();
  }
  const menu = page.getByRole('navigation', { name: 'Menú principal' });
  for (const grupo of ['Resumen', 'Personas', 'Formación', 'Seguimiento', 'Empresa']) {
    await expect(menu.getByRole('list', { name: grupo })).toBeVisible();
  }
  await expect(menu.getByRole('list', { name: 'Resumen' }).getByRole('link')).toHaveText([
    'Tablero',
    'Activación',
  ]);
  // Mismas opciones de siempre: 15 del admin y «Mi perfil».
  await expect(menu.getByRole('link')).toHaveCount(16);
  expect(await sinDesbordeHorizontal(page)).toBe(true);
});
