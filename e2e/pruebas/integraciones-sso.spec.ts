import { randomUUID } from 'node:crypto';
import { expect, type Page, test } from '@playwright/test';
import { iniciarSesionEnNavegador } from '../casos/datos-acceso.js';
import { bd, crearAndina } from '../casos/datos.js';

/**
 * HU-A12 (#61): Admin de empresa → Integraciones (inicio de sesión único con Microsoft o Google),
 * contra la API real y con el login real de María Fuentes (admin_empresa, código 2FA por correo):
 * sin cabeceras de prueba ni API simulada (#139; calidad A1, #93). Las reglas de la API
 * (RN-SEG-10, RN-SEG-08, RN-SEG-12) se prueban además en apps/api. Corre en escritorio y a 360 px.
 */
interface Escenario {
  dominio: string;
  conexion?: string;
}

/** Empresa Andina nueva con María en sesión y, si se pide, una conexión ya creada. */
async function preparar(
  page: Page,
  conexion?: { proveedor: 'microsoft' | 'google'; activa?: boolean },
): Promise<Escenario> {
  const andina = await crearAndina();
  const dominio = `andina-${randomUUID().slice(0, 8)}.pe`;
  let id: string | undefined;
  if (conexion !== undefined) {
    id = (
      await bd().conexionSso.create({
        data: {
          empresa_id: andina.empresa,
          proveedor: conexion.proveedor,
          dominio_permitido: dominio,
          activa: conexion.activa ?? true,
        },
      })
    ).id;
  }
  await iniciarSesionEnNavegador(page, andina.maria);
  return { dominio, conexion: id };
}

const sinDesborde = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

const tarjeta = (page: Page, nombre: 'Microsoft' | 'Google') =>
  page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: nombre, level: 3 }) });

test.describe('HU-A12 · Integraciones de la empresa', () => {
  test.skip(!process.env.DATABASE_URL, 'Necesita DATABASE_URL con la base de pruebas.');

  test('muestra la estructura del prototipo: SSO con Microsoft y Google, sin desborde', async ({
    page,
  }, info) => {
    const e = await preparar(page, { proveedor: 'microsoft' });
    await page.goto('/admin/integraciones');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Integraciones');
    await expect(page.getByRole('heading', { name: 'Inicio de sesión único (SSO)' })).toBeVisible();
    await expect(
      page.getByText(
        'Tus trabajadores entran con la misma cuenta corporativa. Sin contraseñas nuevas.',
      ),
    ).toBeVisible();
    await expect(tarjeta(page, 'Microsoft').getByText('Conectado', { exact: true })).toBeVisible();
    await expect(tarjeta(page, 'Microsoft').getByText(e.dominio)).toBeVisible();
    await expect(tarjeta(page, 'Google').getByText('No conectado')).toBeVisible();
    // El usuario del marco es el de la sesión (GET /me), no uno genérico.
    // El botón de la cuenta, en la cabecera, lleva su nombre (T-89 #465).
    await expect(
      page.getByRole('banner').locator('button[aria-haspopup="menu"]'),
    ).toHaveAccessibleName('María Fuentes');
    if (info.project.name === 'movil-360') {
      await page.getByRole('button', { name: 'Menú', exact: true }).click();
    }
    await expect(page.getByRole('link', { name: 'Integraciones' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(await sinDesborde(page)).toBe(true);
  });

  test('RN-SEG-10: conecta Google con un dominio permitido y valida el dominio', async ({
    page,
  }) => {
    const e = await preparar(page);
    await page.goto('/admin/integraciones');
    await page.getByRole('button', { name: 'Conectar Google' }).click();
    const campo = page.getByLabel('Dominio permitido');
    await expect(campo).toBeFocused();
    await expect(
      page.getByText('Solo entran las cuentas de este dominio que ya existen en tu empresa.'),
    ).toBeVisible();

    await campo.fill('andina');
    await page.getByRole('button', { name: 'Conectar', exact: true }).click();
    await expect(page.getByText('Ingresa un dominio válido, por ejemplo andina.pe.')).toBeVisible();
    await expect(campo).toHaveAttribute('aria-invalid', 'true');

    await campo.fill(e.dominio.toUpperCase());
    const creada = page.waitForResponse(
      (r) => r.url().endsWith('/v1/sso') && r.request().method() === 'POST',
    );
    await page.getByRole('button', { name: 'Conectar', exact: true }).click();
    expect((await creada).status()).toBe(201);
    await expect(
      page.getByRole('status').filter({ hasText: 'Google conectado como proveedor SSO' }),
    ).toBeVisible();
    await expect(tarjeta(page, 'Google').getByText('Conectado', { exact: true })).toBeVisible();
    await expect(tarjeta(page, 'Google').getByText(e.dominio)).toBeVisible();
    expect(await sinDesborde(page)).toBe(true);
  });

  test('una conexión repetida muestra el 409 en el campo', async ({ page }) => {
    const e = await preparar(page, { proveedor: 'google' });
    await page.goto('/admin/integraciones');
    await page.getByRole('button', { name: 'Agregar dominio a Google' }).click();
    await page.getByLabel('Dominio permitido').fill(e.dominio);
    await page.getByRole('button', { name: 'Conectar', exact: true }).click();
    await expect(
      page.getByText('Ya existe una conexión de ese proveedor para ese dominio.'),
    ).toBeVisible();
  });

  test('desconecta, vuelve a conectar y elimina un dominio con confirmación', async ({ page }) => {
    const e = await preparar(page, { proveedor: 'microsoft' });
    await page.goto('/admin/integraciones');
    const microsoft = tarjeta(page, 'Microsoft');

    await page.getByRole('button', { name: `Desconectar Microsoft para ${e.dominio}` }).click();
    await expect(
      page.getByRole('status').filter({ hasText: 'Microsoft desconectado' }),
    ).toBeVisible();
    await expect(microsoft.getByText('No conectado')).toBeVisible();
    await expect(microsoft.getByText('Inactivo')).toBeVisible();

    await page.getByRole('button', { name: `Conectar Microsoft para ${e.dominio}` }).click();
    await expect(microsoft.getByText('Conectado', { exact: true })).toBeVisible();

    await page.getByRole('button', { name: `Eliminar ${e.dominio} de Microsoft` }).click();
    await expect(page.getByText(`¿Eliminar ${e.dominio}?`)).toBeVisible();
    await page.getByRole('button', { name: 'Sí, eliminar' }).click();
    await expect(
      page.getByRole('status').filter({ hasText: `Se eliminó el dominio ${e.dominio}` }),
    ).toBeVisible();
    await expect(microsoft.getByText('No conectado')).toBeVisible();
    expect(await bd().conexionSso.findUnique({ where: { id: e.conexion ?? '' } })).toBeNull();
  });
});

test('sin sesión, Integraciones y Usuarios vuelven a /ingresar', async ({ page }) => {
  for (const ruta of ['/admin/integraciones', '/admin/usuarios']) {
    await page.goto(ruta);
    await expect(page).toHaveURL(/\/ingresar$/);
  }
});
