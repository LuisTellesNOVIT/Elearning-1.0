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
  // 18 del admin, con «Plantillas de correo» (T-135), «Repasos» (T-160) y «Prácticas» (T-170), y «Mi perfil».
  await expect(menu.getByRole('link')).toHaveCount(19);
  expect(await sinDesbordeHorizontal(page)).toBe(true);
});

test('T-100 (#489): el menú lateral tiene las medidas de la muestra aprobada', async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'escritorio', 'Medidas del menú lateral de escritorio');
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/vitrina/admin');
  const lateral = page.getByRole('complementary', { name: 'Menú del portal' });

  // Logo de FeSeguros de 30 px de alto.
  await expect(lateral.getByRole('img', { name: 'FeSeguros' })).toHaveCSS('height', '30px');

  // Ficha: fondo blanco al 6 %, radio de 12 px y padding de 10 px; cuadro blanco de 32 px con las
  // iniciales en azul oscuro; nombre en negrita blanca de 13 px y «Escuela de Prevención» de 11 px.
  const ficha = lateral.locator('.fs-marca__ficha');
  await expect(ficha).toHaveCSS('background-color', 'rgba(255, 255, 255, 0.06)');
  await expect(ficha).toHaveCSS('border-radius', '12px');
  await expect(ficha).toHaveCSS('padding', '10px');
  const cuadro = ficha.locator('.fs-marca__cuadro');
  await expect(cuadro).toHaveText('EA');
  await expect(cuadro).toHaveCSS('width', '32px');
  await expect(cuadro).toHaveCSS('height', '32px');
  await expect(cuadro).toHaveCSS('border-radius', '8px');
  await expect(cuadro).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  await expect(cuadro).toHaveCSS('color', 'rgb(18, 63, 85)');
  const nombre = ficha.locator('.fs-marca__titulo');
  await expect(nombre).toHaveText('Empresa Andina S.A.C.');
  await expect(nombre).toHaveCSS('font-size', '13px');
  await expect(nombre).toHaveCSS('font-weight', '700');
  await expect(nombre).toHaveCSS('color', 'rgb(255, 255, 255)');
  const apoyo = ficha.locator('.fs-marca__subtitulo');
  await expect(apoyo).toHaveText('Escuela de Prevención');
  await expect(apoyo).toHaveCSS('font-size', '11px');
  await expect(apoyo).toHaveCSS('color', 'rgb(143, 179, 199)');

  // Opciones: 14 px, íconos de 18 px, gap de 10 px, padding de 8 × 10 px y radio de 10 px.
  const opcion = lateral.getByRole('link', { name: 'Usuarios' });
  await expect(opcion).toHaveCSS('font-size', '14px');
  await expect(opcion).toHaveCSS('gap', '10px');
  await expect(opcion).toHaveCSS('padding', '8px 10px');
  await expect(opcion).toHaveCSS('border-radius', '10px');
  // Sin el min-height de 44 px que la hacía más alta que en la muestra.
  expect((await opcion.boundingBox())?.height).toBeLessThan(40);
  await expect(opcion.locator('svg')).toHaveCSS('width', '18px');

  // Títulos de grupo: 10.5 px, peso 700, espaciado de .1em, #7FA3B8 y margen 14px 10px 4px.
  const grupo = lateral.locator('.fs-menu__grupo').first();
  await expect(grupo).toHaveCSS('font-size', '10.5px');
  await expect(grupo).toHaveCSS('font-weight', '700');
  await expect(grupo).toHaveCSS('letter-spacing', '1.05px');
  await expect(grupo).toHaveCSS('color', 'rgb(127, 163, 184)');
  await expect(grupo).toHaveCSS('margin', '14px 10px 4px');

  // Plegado, la ficha se reduce a su cuadro de 32 px y el pie se oculta.
  await page.getByRole('button', { name: 'Ocultar menú' }).click();
  await expect(cuadro).toBeVisible();
  await expect(lateral.getByRole('img', { name: 'FeSeguros' })).toBeHidden();
  await expect(ficha.locator('.fs-marca__textos')).toHaveCSS('position', 'absolute');
  const caja = await ficha.boundingBox();
  expect(caja?.width).toBeLessThanOrEqual(52);
  expect(caja?.height).toBe(32);
  await expect(lateral.getByText('Plataforma operada por NOVIT Learning')).toBeHidden();
  await page.getByRole('button', { name: 'Mostrar menú' }).click();
});
