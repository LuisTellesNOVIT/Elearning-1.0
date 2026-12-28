/**
 * Pasos de CP-REP-12 (T-69 #410, decisión de NOVIT del 16/12/2026 en #45, opción A): el superadmin y
 * el admin de aseguradora entran al Tablero consolidado de la consola después del login real, con la
 * tabla «Cumplimiento por empresa» y «⬇ PDF» a la vista imprimible «Consolidado». Cubre también la
 * parte de UI de CP-REP-06 (el consolidado del admin de FeSeguros).
 *
 * «Pulsa «⬇ PDF»» y «La pantalla funciona en 360 px de ancho» son pasos compartidos de reportes.ts;
 * el segundo usa la revisión propia de este escenario (`mundo.revisar360`).
 */
import { expect, type Page } from '@playwright/test';
import { adminDeAseguradora, type CuentaAseguradora } from '../datos-aseguradora.js';
import { cantidadCodigos2fa, codigoTotp, crearEmpresa, ultimoCodigo2fa } from '../datos-acceso.js';
import { superadminEnNavegador, type Superadmin } from '../datos-integraciones.js';
import { bd, CLAVE_E2E, crearAndina } from '../datos.js';
import {
  conCertificado,
  crearCursoReporte,
  crearTrabajador,
  indicador,
  panel,
  valorIndicador,
} from '../datos-reportes.js';
import { Cuando, Dado, Entonces, type Mundo } from './bdd.js';

interface EstadoTableroConsola {
  andina?: string;
  arequipa?: string;
  minera?: string;
  aseguradora?: CuentaAseguradora;
  superadmin?: Superadmin;
  /** Lo que vio el admin de FeSeguros al llegar. */
  llegadaAseguradora?: { url: string; primeraOpcion: string; bienvenida: number };
  filasAseguradora?: string[][];
  cumplimientoTablero?: string;
  detalleAndina?: string;
  imprimible?: { url: string; titulo: string; cumplimiento: string };
  llegadaSuperadmin?: { url: string; intro: string; minera: number; andina: number };
}

const estado = (mundo: Mundo): EstadoTableroConsola => mundo;

function exigir<T>(valor: T | undefined, que: string): T {
  if (valor === undefined) throw new Error(`Falta ${que} en el escenario.`);
  return valor;
}

const menu = (page: Page) => page.getByRole('navigation', { name: 'Menú principal' });
const tablaEmpresas = (page: Page) => panel(page, 'Cumplimiento por empresa').getByRole('table');

/** Llena el login real y escribe el código del segundo paso. */
async function ingresarConCodigo(
  page: Page,
  email: string,
  clave: string,
  codigo: () => Promise<string>,
): Promise<void> {
  await page.context().clearCookies();
  await page.goto('/ingresar');
  await page.getByLabel('Correo o DNI').fill(email);
  await page.getByLabel('Contraseña o PIN').fill(clave);
  await page.getByRole('button', { name: 'Ingresar' }).click();
  await expect(page.getByLabel('Código de verificación')).toBeVisible({ timeout: 20_000 });
  await page.getByLabel('Código de verificación').fill(await codigo());
  await page.getByRole('button', { name: 'Verificar' }).click();
}

/** Espera el Tablero de la consola con sus indicadores. */
async function esperarTablero(page: Page): Promise<void> {
  await expect(page).toHaveURL(/\/consola\/tablero(\?|$)/, { timeout: 30_000 });
  await expect(page.getByRole('heading', { name: 'Tablero de control', level: 1 })).toBeVisible();
  await expect(indicador(page, 'Cumplimiento general')).toBeVisible({ timeout: 30_000 });
}

Dado(
  'el admin de FeSeguros, el superadmin, Empresa Andina y Constructora Arequipa de FeSeguros con cursos obligatorios asignados, y Minera del Sur de otra aseguradora',
  async ({ mundo }) => {
    const e = estado(mundo);
    // FeSeguros: Andina 1 de 2 (50 %) y Arequipa 1 de 1 (100 %); consolidado 2 de 3 (67 %).
    const a = await crearAndina();
    const { aseguradora_id } = await bd().empresa.findUniqueOrThrow({
      where: { id: a.empresa },
      select: { aseguradora_id: true },
    });
    const arequipa = await bd().empresa.create({
      data: {
        aseguradora_id,
        razon_social: 'Constructora Arequipa S.A.',
        ruc: `20${String(Date.now()).slice(-9)}`,
        rubro: 'construccion',
        origen: 'manual',
        estado: 'activa',
      },
    });
    const sstAndina = await crearCursoReporte(a.empresa, 'Seguridad y Salud en el Trabajo');
    await conCertificado(
      a.empresa,
      await crearTrabajador(a.empresa, a.sedes.lima, 'Ana'),
      sstAndina.id,
      'vigente',
    );
    await conCertificado(
      a.empresa,
      await crearTrabajador(a.empresa, a.sedes.lima, 'Beto'),
      sstAndina.id,
      'vencido',
    );
    const sstArequipa = await crearCursoReporte(arequipa.id, 'Trabajos en altura');
    await conCertificado(
      arequipa.id,
      await crearTrabajador(arequipa.id, null, 'Carla'),
      sstArequipa.id,
      'vigente',
    );
    // Otra aseguradora (crearEmpresa crea la suya).
    const minera = await crearEmpresa('Minera del Sur S.A.');
    const sstMinera = await crearCursoReporte(minera, 'Espacios confinados');
    await conCertificado(
      minera,
      await crearTrabajador(minera, null, 'Dante'),
      sstMinera.id,
      'vigente',
    );

    e.andina = a.empresa;
    e.arequipa = arequipa.id;
    e.minera = minera;
    e.aseguradora = await adminDeAseguradora(aseguradora_id, 'Valeria');
  },
);

Cuando(
  'El admin de FeSeguros ingresa con su correo, su contraseña y el código 2FA',
  async ({ page, mundo }) => {
    const e = estado(mundo);
    const cuenta = exigir(e.aseguradora, 'el admin de FeSeguros');
    const antes = await cantidadCodigos2fa(cuenta.email);
    await ingresarConCodigo(page, cuenta.email, CLAVE_E2E, () =>
      ultimoCodigo2fa(cuenta.email, antes + 1),
    );
    await esperarTablero(page);
    e.llegadaAseguradora = {
      url: new URL(page.url()).pathname,
      primeraOpcion: (await menu(page).getByRole('link').first().innerText()).trim(),
      bienvenida: await page.getByText(/Ya ingresaste a la consola/).count(),
    };
    const filas: string[][] = [];
    for (const fila of await tablaEmpresas(page).locator('tbody tr').all()) {
      filas.push(
        (await fila.locator('td').allInnerTexts()).map((t) => t.replace(/\s+/g, ' ').trim()),
      );
    }
    e.filasAseguradora = filas;
    e.cumplimientoTablero = await valorIndicador(page, 'Cumplimiento general');
  },
);

Cuando(
  'Abre Empresa Andina desde la tabla «Cumplimiento por empresa» y vuelve al Tablero',
  async ({ page, mundo }) => {
    const e = estado(mundo);
    await tablaEmpresas(page).getByRole('link', { name: 'Empresa Andina S.A.C.' }).click();
    await expect(page).toHaveURL(/\/consola\/clientes\/[0-9a-f-]+(\?|$)/);
    await expect(page.getByRole('heading', { name: 'Empresa Andina S.A.C.' })).toBeVisible({
      timeout: 20_000,
    });
    e.detalleAndina = new URL(page.url()).pathname;
    await menu(page).getByRole('link', { name: 'Tablero' }).click();
    await esperarTablero(page);
  },
);

Cuando(
  'El superadmin ingresa con su correo, su contraseña y el código de su app autenticadora',
  async ({ page, mundo }) => {
    const e = estado(mundo);
    // Guarda lo que mostró la vista imprimible del paso anterior («Pulsa «⬇ PDF»», reportes.ts).
    e.imprimible = {
      url: page.url(),
      titulo: (await page.getByRole('heading', { level: 1 }).innerText()).trim(),
      cumplimiento: await valorIndicador(page, 'Cumplimiento general'),
    };
    // Superadmin con su app autenticadora registrada; entra con el login real, no con la cookie.
    const sa = await superadminEnNavegador(page, exigir(e.andina, 'Empresa Andina'));
    e.superadmin = sa;
    await ingresarConCodigo(page, sa.email, sa.password, () =>
      Promise.resolve(codigoTotp(sa.totp)),
    );
    await esperarTablero(page);
    const tabla = tablaEmpresas(page);
    await expect(tabla).toBeVisible({ timeout: 30_000 });
    e.llegadaSuperadmin = {
      url: new URL(page.url()).pathname,
      intro: (await page.getByText(/Visión centralizada del avance/).innerText()).trim(),
      minera: await tabla
        .locator(`a[href="/consola/clientes/${exigir(e.minera, 'Minera del Sur')}"]`)
        .count(),
      andina: await tabla
        .locator(`a[href="/consola/clientes/${exigir(e.andina, 'Empresa Andina')}"]`)
        .count(),
    };
    mundo.revisar360 = async (p: Page) => {
      await p.setViewportSize({ width: 360, height: 740 });
      await expect(indicador(p, 'Cumplimiento general')).toBeVisible();
      await expect(tablaEmpresas(p)).toBeVisible();
      const ancho = await p.evaluate(() => document.documentElement.scrollWidth);
      expect(ancho).toBeLessThanOrEqual(360);
      // En el celular cada empresa es una tarjeta con la etiqueta de cada dato.
      const celda = tablaEmpresas(p).locator('td[data-columna="Cumplimiento"]').first();
      expect(
        await celda.evaluate((td) => getComputedStyle(td, '::before').getPropertyValue('content')),
      ).toBe('"Cumplimiento"');
    };
  },
);

Entonces(
  'El admin de FeSeguros llega a «Tablero», la primera opción del menú de la consola, y no a una pantalla de bienvenida',
  ({ mundo }) => {
    const llegada = exigir(estado(mundo).llegadaAseguradora, 'la llegada del admin de FeSeguros');
    expect(llegada.url).toBe('/consola/tablero');
    expect(llegada.primeraOpcion).toBe('Tablero');
    expect(llegada.bienvenida).toBe(0);
  },
);

Entonces(
  'Ve el consolidado de sus empresas y el cumplimiento de Empresa Andina y Constructora Arequipa, sin Minera del Sur',
  ({ mundo }) => {
    const e = estado(mundo);
    // Consolidado: 2 de 3 = 67 %. De mayor a menor: Arequipa 1 de 1 y Andina 1 de 2.
    expect(e.cumplimientoTablero).toBe('67 %');
    expect(e.filasAseguradora).toEqual([
      ['Constructora Arequipa S.A.', '1', '100 %', '1 de 1', '1 de 1', '0', '0'],
      ['Empresa Andina S.A.C.', '3', '50 %', '1 de 2', '1 de 2', '1', '0'],
    ]);
  },
);

Entonces('Empresa Andina abre su detalle en Clientes', ({ mundo }) => {
  const e = estado(mundo);
  expect(e.detalleAndina).toBe(`/consola/clientes/${exigir(e.andina, 'Empresa Andina')}`);
});

Entonces(
  '«⬇ PDF» abre la vista imprimible «Consolidado» con el mismo cumplimiento del Tablero',
  ({ mundo }) => {
    const e = estado(mundo);
    const imprimible = exigir(e.imprimible, 'la vista imprimible');
    const url = new URL(imprimible.url);
    expect(url.pathname).toBe('/admin/reportes/avance/imprimir');
    // Sin empresa_id: el consolidado del alcance.
    expect(url.searchParams.get('empresa_id')).toBeNull();
    expect(imprimible.titulo).toBe('Consolidado');
    expect(imprimible.cumplimiento).toBe(e.cumplimientoTablero);
  },
);

Entonces(
  'El superadmin también llega al Tablero, con el consolidado de todas las empresas',
  ({ mundo }) => {
    const llegada = exigir(estado(mundo).llegadaSuperadmin, 'la llegada del superadmin');
    expect(llegada.url).toBe('/consola/tablero');
    expect(llegada.intro).toContain('todas las empresas');
    // T-173 (#626): las de la compañía elegida; Minera del Sur es de la otra y no se mezcla.
    expect(llegada.andina).toBe(1);
    expect(llegada.minera).toBe(0);
  },
);
