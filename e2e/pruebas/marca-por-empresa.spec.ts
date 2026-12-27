import { expect, test, type Page } from '@playwright/test';
import {
  type ClaveMarca,
  type RolSimulado,
  type Sesion,
  simularApi,
  uuid,
} from '../casos/api-simulada-marca.js';

/**
 * T-173 (#626, RN-ORG-07): una plataforma y dos logins. Cada persona ve la marca de su aseguradora en
 * todas las pantallas: ni textos, ni título, ni colores de la otra. Corre a 1280 y a 360 px.
 */
const OTRA: Record<ClaveMarca, { textos: RegExp; colores: string[]; menu: string }> = {
  sanna: {
    textos: /FeSeguros|Escuela de Prevención/i,
    // #287DA1, #0B2A3A, #1F6283 y #165069.
    colores: ['40, 125, 161', '11, 42, 58', '31, 98, 131', '22, 80, 105'],
    menu: '11, 42, 58',
  },
  feseguros: {
    textos: /SANNA|Escuela de Salud/i,
    // #007A41, #005C31, #00512D, #003D22 y #35AD55.
    colores: ['0, 122, 65', '0, 92, 49', '0, 81, 45', '0, 61, 34', '53, 173, 85'],
    menu: '0, 61, 34',
  },
};
const contraria = (marca: ClaveMarca): ClaveMarca => (marca === 'sanna' ? 'feseguros' : 'sanna');

const PANTALLAS: [string, RolSimulado | null][] = [
  ['/inicio', 'trabajador'],
  ['/mis-cursos', 'trabajador'],
  ['/catalogo', 'trabajador'],
  [`/cursos/${uuid(100)}`, 'trabajador'],
  ['/certificados', 'trabajador'],
  ['/logros', 'trabajador'],
  ['/rutas', 'trabajador'],
  ['/comunidades', 'trabajador'],
  ['/perfil', 'trabajador'],
  ['/admin/tablero', 'admin_empresa'],
  ['/admin/usuarios', 'admin_empresa'],
  ['/admin/reportes', 'admin_empresa'],
  ['/admin/reportes/avance/imprimir', 'admin_empresa'],
  ['/admin/calificaciones', 'admin_empresa'],
  ['/admin/certificados', 'admin_empresa'],
  ['/admin/encuestas', 'admin_empresa'],
  ['/admin/comunidades', 'admin_empresa'],
  ['/admin/personalizacion', 'admin_empresa'],
  ['/consola/tablero', 'admin_aseguradora'],
  ['/consola/clientes', 'admin_aseguradora'],
  ['/exportaciones/x1', 'admin_empresa'],
  ['/cambiar-contrasena', 'trabajador'],
  ['/verificar/X-2026-ABCDEFGH', null],
];
const ACCESO = ['ingresar', 'recuperar', 'olvide-mi-pin', 'restablecer', 'activar/un-token'];

/** Textos, alternativas, título y colores que se ven en la página. */
const loQueSeVe = (page: Page) =>
  page.evaluate(() => {
    const colores = new Set<string>();
    const textos = [document.title, document.body.innerText];
    for (const e of document.querySelectorAll<HTMLElement>('body, body *')) {
      const c = getComputedStyle(e);
      if (c.visibility === 'hidden' || c.display === 'none') continue;
      for (const propiedad of [
        'color',
        'background-color',
        'background-image',
        'border-top-color',
        'border-bottom-color',
        'fill',
        'stroke',
      ]) {
        colores.add(c.getPropertyValue(propiedad));
      }
      textos.push(e.getAttribute('alt') ?? '', e.getAttribute('aria-label') ?? '');
      if (e instanceof HTMLImageElement) textos.push(e.src.split('/').pop() ?? '');
    }
    for (const s of ['meta[name="theme-color"]', 'meta[name="application-name"]']) {
      textos.push(document.querySelector(s)?.getAttribute('content') ?? '');
    }
    return { colores: [...colores].join(' | '), textos: textos.join('\n') };
  });

async function soloSuMarca(page: Page, marca: ClaveMarca, donde: string) {
  const { colores, textos } = await loQueSeVe(page);
  // Sin título ni texto, la página se cayó: no probaría nada.
  expect.soft(textos, `${donde}: la página se ve`).not.toMatch(/^\n|couldn.t load/);
  const otra = OTRA[marca];
  const lineas = textos.split('\n').filter((l) => otra.textos.test(l));
  expect.soft(lineas, `${donde}: textos de la otra marca`).toEqual([]);
  const ajenos = otra.colores.filter(
    (c) => colores.includes(`(${c})`) || colores.includes(`(${c},`),
  );
  expect.soft(ajenos, `${donde}: colores de la otra marca`).toEqual([]);
  const desborde = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect.soft(desborde, `${donde}: desborde horizontal`).toBeLessThanOrEqual(0);
}

/** Anota cada color de fondo del marco que llega a pintarse, para detectar un destello. */
const vigilarMarco = (page: Page) =>
  page.addInitScript(() => {
    const vistos: string[] = [];
    Object.assign(window, { vistos });
    const mirar = () => {
      for (const e of document.querySelectorAll('.fs-marco, .fs-marco *')) {
        const c = getComputedStyle(e).backgroundColor;
        if (!vistos.includes(c)) vistos.push(c);
      }
      requestAnimationFrame(mirar);
    };
    requestAnimationFrame(mirar);
  });
const marcoVisto = (page: Page) =>
  page.evaluate(() => (window as unknown as { vistos: string[] }).vistos.join(' | '));

const saludo = (page: Page) => page.getByRole('heading', { name: /^Hola,/ }).first();

async function ingresar(page: Page) {
  await page.getByLabel(/Correo o DNI/).fill('40000001');
  await page.getByRole('textbox', { name: /Contraseña o PIN/ }).fill('123456');
  await page.getByRole('button', { name: /^Ingresar/ }).click();
  await page.waitForURL('**/inicio');
  await expect(saludo(page)).toBeVisible();
}

for (const marca of ['sanna', 'feseguros'] as const) {
  test.describe(`RN-ORG-07 · T-173: la plataforma con la marca ${marca}`, () => {
    // El navegador recuerda la otra marca: manda la de la cuenta.
    test.beforeEach(async ({ page }) => {
      await page.addInitScript((otra) => {
        if (sessionStorage.getItem('puesta') !== null) return;
        localStorage.setItem('novit-marca', otra);
        sessionStorage.setItem('puesta', '1');
      }, contraria(marca));
    });

    for (const [ruta, rol] of PANTALLAS) {
      test(`T-173: ${ruta} no lleva nada de la otra marca (${marca})`, async ({ page }) => {
        await simularApi(page, { marca, rol });
        await page.goto(ruta);
        await expect(page.locator('html')).toHaveAttribute('data-marca', marca);
        await page.waitForLoadState('networkidle');
        await soloSuMarca(page, marca, ruta);
      });
    }

    for (const pantalla of ACCESO) {
      test(`T-173: la pantalla ${pantalla} lleva su marca (${marca})`, async ({ page }) => {
        await simularApi(page, { marca, rol: null });
        await page.goto(
          pantalla === 'ingresar' ? `/${marca}/ingresar` : `/${pantalla}?marca=${marca}`,
        );
        await page.waitForLoadState('networkidle');
        await soloSuMarca(page, marca, pantalla);
      });
    }
  });
}

test('RN-ORG-07 · T-173: la landing de salud se ve entera y en verde sin JavaScript', async ({
  browser,
}) => {
  const contexto = await browser.newContext({ javaScriptEnabled: false });
  const page = await contexto.newPage();
  await page.goto('/sanna');
  const boton = page.getByRole('link', { name: 'Ingresar a mis cursos' });
  await expect(boton).toHaveCSS('background-color', 'rgb(0, 122, 65)');
  await expect(page.locator('img[src*="vista-computadora"]')).toBeVisible();
  await contexto.close();
});

test.describe('RN-ORG-07 · T-173: la marca es la de la cuenta', () => {
  test('T-173: una cuenta de SANNA que entra por /ingresar no llega a ver el menú azul', async ({
    page,
  }) => {
    await vigilarMarco(page);
    await simularApi(page, { marca: 'sanna', rol: null });
    await page.goto('/ingresar');
    await ingresar(page);
    await soloSuMarca(page, 'sanna', '/inicio');
    const visto = await marcoVisto(page);
    expect(visto).toContain('rgb');
    expect(visto).not.toContain(OTRA.sanna.menu);
  });

  test('T-173: al cambiar de cuenta en el mismo navegador no queda nada de la anterior', async ({
    context,
    page,
  }) => {
    const sesion: Sesion = { marca: 'sanna', rol: null };
    // En el contexto: el service worker está activo y también pide.
    await simularApi(context, sesion);
    for (const marca of ['sanna', 'feseguros', 'sanna'] as const) {
      sesion.marca = marca;
      await page.goto(`/${marca}/ingresar`);
      await soloSuMarca(page, marca, `/${marca}/ingresar`);
      await ingresar(page);
      await page.reload();
      await expect(saludo(page)).toBeVisible();
      await soloSuMarca(page, marca, '/inicio tras recargar');
      await page.goto('/perfil');
      await page.getByRole('main').getByRole('button', { name: 'Cerrar sesión' }).click();
      await page.waitForURL(`**/${marca}/ingresar`);
    }
  });

  for (const marca of ['sanna', 'feseguros'] as const) {
    test(`T-173: la página sin conexión y la aplicación instalada son de ${marca}`, async ({
      page,
    }) => {
      await simularApi(page, { marca, rol: null });
      await page.goto(`/${marca}/ingresar`);
      await page.waitForLoadState('networkidle');
      const manifiesto = await page.evaluate(async () => {
        const href = document.querySelector<HTMLLinkElement>('link[rel="manifest"]')?.href ?? '';
        return (await fetch(href)).text();
      });
      expect(manifiesto).not.toMatch(OTRA[marca].textos);
      await page.goto('/sin-conexion.html');
      await soloSuMarca(page, marca, 'sin conexión');
    });
  }

  for (const marca of ['sanna', 'feseguros'] as const) {
    test(`T-173: el certificado de ${marca} se verifica con su marca aunque el navegador recuerde otra`, async ({
      page,
    }) => {
      const otra = contraria(marca);
      await page.addInitScript((clave) => {
        localStorage.setItem('novit-marca', clave);
      }, otra);
      await simularApi(page, { marca, rol: null });
      await page.goto('/verificar/X-2026-ABCDEFGH');
      await expect(page.getByText('María Salas')).toBeVisible();
      await soloSuMarca(page, marca, '/verificar');
      // Verlo no cambia el login que recuerda este navegador.
      expect(await page.evaluate(() => localStorage.getItem('novit-marca'))).toBe(otra);
    });
  }
});
