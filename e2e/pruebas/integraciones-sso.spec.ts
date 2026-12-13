import { expect, type Page, type Route, test } from '@playwright/test';

/**
 * HU-A12 (#61): Admin de empresa → Integraciones (inicio de sesión único con Microsoft o Google).
 * La API se simula en el navegador porque el inicio de sesión llega con #59; las reglas de la API
 * (RN-SEG-10, RN-SEG-08, RN-SEG-12) se prueban en apps/api. Corre en escritorio y a 360 px.
 */
interface Conexion {
  id: string;
  empresa_id: string;
  proveedor: 'microsoft' | 'google';
  dominio_permitido: string;
  activa: boolean;
}

const ANDINA = 'e0000000-0000-4000-8000-0000000000a1';
const ORIGEN = 'http://localhost:3000';

const cors = {
  'access-control-allow-origin': ORIGEN,
  'access-control-allow-credentials': 'true',
  'access-control-allow-methods': 'GET,POST,PATCH,DELETE,OPTIONS',
  'access-control-allow-headers': 'content-type,accept',
};

/** API falsa de /v1/sso con las respuestas de 07-api-rest.md. */
async function simularApi(page: Page, iniciales: Conexion[] = [], estadoListado = 200) {
  const conexiones = [...iniciales];
  const pedidos: { metodo: string; ruta: string; cuerpo: unknown }[] = [];
  const responder = (route: Route, status: number, cuerpo?: unknown) =>
    route.fulfill({
      status,
      headers: { ...cors, 'content-type': 'application/json' },
      body: cuerpo === undefined ? '' : JSON.stringify(cuerpo),
    });

  await page.route('**/v1/sso**', async (route) => {
    const solicitud = route.request();
    const metodo = solicitud.method();
    if (metodo === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const ruta = new URL(solicitud.url()).pathname;
    const cuerpo = solicitud.postDataJSON() as Record<string, unknown> | null;
    pedidos.push({ metodo, ruta, cuerpo });
    const id = ruta.split('/')[3];

    if (metodo === 'GET') {
      if (estadoListado === 401) {
        return responder(route, 401, {
          error: { codigo: 'NO_AUTENTICADO', mensaje: 'Debes iniciar sesión.' },
        });
      }
      return responder(route, 200, conexiones);
    }
    if (metodo === 'POST') {
      const pedido = cuerpo?.dominio_permitido;
      const dominio = (typeof pedido === 'string' ? pedido : '').trim().toLowerCase();
      if (!/^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(dominio)) {
        return responder(route, 422, {
          error: {
            codigo: 'VALIDACION',
            mensaje: 'Hay campos inválidos.',
            fields: [
              {
                campo: 'dominio_permitido',
                codigo: 'esDominio',
                mensaje: 'Ingresa un dominio válido, por ejemplo andina.pe.',
              },
            ],
          },
        });
      }
      if (
        conexiones.some((c) => c.proveedor === cuerpo?.proveedor && c.dominio_permitido === dominio)
      ) {
        return responder(route, 409, {
          error: {
            codigo: 'CONFLICTO',
            mensaje: 'Ya existe una conexión de ese proveedor para ese dominio.',
          },
        });
      }
      const nueva: Conexion = {
        id: `c${conexiones.length + 1}`,
        empresa_id: ANDINA,
        proveedor: cuerpo?.proveedor as Conexion['proveedor'],
        dominio_permitido: dominio,
        activa: true,
      };
      conexiones.push(nueva);
      return responder(route, 201, nueva);
    }
    const conexion = conexiones.find((c) => c.id === id);
    if (conexion === undefined) {
      return responder(route, 404, {
        error: { codigo: 'NO_ENCONTRADO', mensaje: 'El recurso no existe.' },
      });
    }
    if (metodo === 'PATCH') {
      conexion.activa = Boolean(cuerpo?.activa);
      return responder(route, 200, conexion);
    }
    conexiones.splice(conexiones.indexOf(conexion), 1);
    return responder(route, 204);
  });
  return { conexiones, pedidos };
}

const sinDesborde = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

const tarjeta = (page: Page, nombre: 'Microsoft' | 'Google') =>
  page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: nombre, level: 3 }) });

test.describe('HU-A12 · Integraciones de la empresa', () => {
  test('muestra la estructura del prototipo: SSO con Microsoft y Google, sin desborde', async ({
    page,
  }, info) => {
    await simularApi(page, [
      {
        id: 'c1',
        empresa_id: ANDINA,
        proveedor: 'microsoft',
        dominio_permitido: 'andina.pe',
        activa: true,
      },
    ]);
    await page.goto('/admin/integraciones');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Integraciones');
    await expect(page.getByRole('heading', { name: 'Inicio de sesión único (SSO)' })).toBeVisible();
    await expect(
      page.getByText(
        'Tus trabajadores entran con la misma cuenta corporativa. Sin contraseñas nuevas.',
      ),
    ).toBeVisible();
    await expect(tarjeta(page, 'Microsoft').getByText('Conectado', { exact: true })).toBeVisible();
    await expect(tarjeta(page, 'Microsoft').getByText('andina.pe')).toBeVisible();
    await expect(tarjeta(page, 'Google').getByText('No conectado')).toBeVisible();
    if (info.project.name === 'movil-360') {
      await page.getByRole('button', { name: 'Menú' }).click();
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
    const api = await simularApi(page);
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

    await campo.fill('Andina.pe');
    await page.getByRole('button', { name: 'Conectar', exact: true }).click();
    await expect(
      page.getByRole('status').filter({ hasText: 'Google conectado como proveedor SSO' }),
    ).toBeVisible();
    await expect(tarjeta(page, 'Google').getByText('Conectado', { exact: true })).toBeVisible();
    expect(api.pedidos.filter((p) => p.metodo === 'POST').at(-1)?.cuerpo).toEqual({
      proveedor: 'google',
      dominio_permitido: 'Andina.pe',
    });
    expect(await sinDesborde(page)).toBe(true);
  });

  test('una conexión repetida muestra el 409 en el campo', async ({ page }) => {
    await simularApi(page, [
      {
        id: 'c1',
        empresa_id: ANDINA,
        proveedor: 'google',
        dominio_permitido: 'andina.pe',
        activa: true,
      },
    ]);
    await page.goto('/admin/integraciones');
    await page.getByRole('button', { name: 'Agregar dominio a Google' }).click();
    await page.getByLabel('Dominio permitido').fill('andina.pe');
    await page.getByRole('button', { name: 'Conectar', exact: true }).click();
    await expect(
      page.getByText('Ya existe una conexión de ese proveedor para ese dominio.'),
    ).toBeVisible();
  });

  test('desconecta, vuelve a conectar y elimina un dominio con confirmación', async ({ page }) => {
    const api = await simularApi(page, [
      {
        id: 'c1',
        empresa_id: ANDINA,
        proveedor: 'microsoft',
        dominio_permitido: 'andina.pe',
        activa: true,
      },
    ]);
    await page.goto('/admin/integraciones');
    const microsoft = tarjeta(page, 'Microsoft');

    await page.getByRole('button', { name: 'Desconectar Microsoft para andina.pe' }).click();
    await expect(
      page.getByRole('status').filter({ hasText: 'Microsoft desconectado' }),
    ).toBeVisible();
    await expect(microsoft.getByText('No conectado')).toBeVisible();
    await expect(microsoft.getByText('Inactivo')).toBeVisible();

    await page.getByRole('button', { name: 'Conectar Microsoft para andina.pe' }).click();
    await expect(microsoft.getByText('Conectado', { exact: true })).toBeVisible();

    await page.getByRole('button', { name: 'Eliminar andina.pe de Microsoft' }).click();
    await expect(page.getByText('¿Eliminar andina.pe?')).toBeVisible();
    await page.getByRole('button', { name: 'Sí, eliminar' }).click();
    await expect(
      page.getByRole('status').filter({ hasText: 'Se eliminó el dominio andina.pe' }),
    ).toBeVisible();
    await expect(microsoft.getByText('No conectado')).toBeVisible();
    expect(api.pedidos.map((p) => `${p.metodo} ${p.ruta}`)).toEqual([
      'GET /v1/sso',
      'PATCH /v1/sso/c1',
      'PATCH /v1/sso/c1',
      'DELETE /v1/sso/c1',
    ]);
  });

  test('sin sesión muestra el mensaje de la API', async ({ page }) => {
    await simularApi(page, [], 401);
    await page.goto('/admin/integraciones');
    await expect(
      page.getByRole('alert').filter({ hasText: 'Debes iniciar sesión.' }),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: /Conectar/ })).toHaveCount(0);
  });
});
