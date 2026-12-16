import { expect, type Page, test } from '@playwright/test';
import { api, cantidadCodigos2fa, crearCuenta, ultimoCodigo2fa } from '../casos/datos-acceso.js';

/**
 * Pantalla de retorno del SSO (#139; RN-SEG-10, decisión #99). La API vuelve a /ingresar/sso con
 * el paso siguiente en el fragmento. La ida y vuelta completa con el proveedor OIDC simulado está
 * en los casos CP-SEG-14, 15 y 18 (casos/pasos/acceso-y-seguridad-sso.ts, T-56 #375): aquí se
 * prueba la mitad de la web, en escritorio y a 360 px.
 */
async function sinDesborde(page: Page) {
  return page.evaluate(
    () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
  );
}

test.describe('Retorno del SSO (#139)', () => {
  test('RN-SEG-10: el rechazo muestra el mensaje de la regla y limpia la URL', async ({ page }) => {
    await page.goto('/ingresar/sso#error=SIN_PERMISO');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      'No pudimos iniciar tu sesión',
    );
    await expect(page.getByText('Tu cuenta no está registrada en esta empresa.')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Volver a ingresar' })).toHaveAttribute(
      'href',
      '/ingresar',
    );
    expect(new URL(page.url()).hash).toBe('');
    expect(await sinDesborde(page)).toBe(true);

    // Cada vuelta del SSO es una navegación completa (302/303 de la API).
    await page.goto('/ingresar');
    await page.goto('/ingresar/sso#error=NO_AUTENTICADO');
    await expect(
      page.getByText('No pudimos completar el ingreso con Microsoft o Google. Inténtalo de nuevo.'),
    ).toBeVisible();
  });

  test('decisiones #4 y #116: el selector de empresa vuelve al proveedor con la empresa elegida', async ({
    page,
  }) => {
    const empresas = [
      { id: '7d1c1f0e-1b2a-4c3d-8e9f-0a1b2c3d4e5f', nombre: 'Empresa Andina S.A.C.' },
      { id: '8e2d2f1f-2c3b-4d4e-9f0a-1b2c3d4e5f60', nombre: 'Constructora Arequipa S.A.' },
    ];
    const fragmento = new URLSearchParams({
      proveedor: 'google',
      empresas: Buffer.from(JSON.stringify(empresas)).toString('base64url'),
    });
    // La ida al proveedor se intercepta: aquí solo importa a dónde va.
    let ida = '';
    await page.route('**/v1/auth/sso/google?*', async (ruta) => {
      ida = ruta.request().url();
      await ruta.fulfill({ status: 204 });
    });
    await page.goto(`/ingresar/sso#${fragmento.toString()}`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Elige la empresa');
    expect(await sinDesborde(page)).toBe(true);
    await page.getByRole('button', { name: 'Constructora Arequipa S.A.' }).click();
    await expect.poll(() => ida).toContain(`/v1/auth/sso/google?empresa_id=${empresas[1]?.id}`);
  });

  test.describe('con la base de pruebas', () => {
    test.skip(!process.env.DATABASE_URL, 'Necesita DATABASE_URL con la base de pruebas.');

    test('CP-SEG-18 · decisión #99: con el desafío, pide el código y con el correcto entra al Tablero', async ({
      page,
    }) => {
      // El desafío lo crea el login de la misma cuenta: el mismo que crea el retorno del SSO.
      const maria = await crearCuenta('admin_empresa', { nombres: 'María', apellido: 'Fuentes' });
      const antes = await cantidadCodigos2fa(maria.email);
      const login = await api('POST', '/auth/login', {
        cuerpo: { identificador: maria.email, clave: maria.password },
      });
      expect(login.cuerpo.requiere_2fa).toBe(true);
      const desafio = String(login.cuerpo.desafio_id);

      await page.goto(`/ingresar/sso#desafio=${desafio}&canal=correo`);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Verificación en dos pasos');
      await expect(
        page.getByText('Te enviamos un código de 6 dígitos a tu correo. Vence en 5 minutos.'),
      ).toBeVisible();
      expect(new URL(page.url()).hash).toBe('');
      expect(await sinDesborde(page)).toBe(true);
      await page
        .getByLabel('Código de verificación')
        .fill(await ultimoCodigo2fa(maria.email, antes + 1));
      await page.getByLabel('Recordar este dispositivo por 30 días').check();
      await page.getByRole('button', { name: 'Verificar' }).click();
      await expect(page).toHaveURL(/\/admin\/tablero$/);
    });

    test('CP-SEG-15: con la sesión en la cookie del refresh, el trabajador entra a su Inicio', async ({
      page,
    }) => {
      const rosa = await crearCuenta('trabajador', { nombres: 'Rosa', apellido: 'Quispe' });
      // El retorno del SSO deja la cookie del refresh; aquí la deja el login de la misma cuenta.
      const login = await page.request.post('/v1/auth/login', {
        data: { identificador: rosa.email, clave: rosa.password },
      });
      expect(login.status()).toBe(200);
      await page.goto('/ingresar/sso');
      await expect(page).toHaveURL(/\/inicio$/);
    });

    test('sin sesión, vuelve a ingresar', async ({ page }) => {
      await page.goto('/ingresar/sso');
      await expect(
        page.getByText(
          'No pudimos completar el ingreso con Microsoft o Google. Inténtalo de nuevo.',
        ),
      ).toBeVisible();
    });
  });
});
