import { expect, type Page, test } from '@playwright/test';

/**
 * Pantallas de acceso con la marca FeSeguros (HU-T01, #59). Corre en escritorio y a 360 px
 * (proyecto movil-360): estructura y textos del prototipo, sin desborde horizontal.
 */
const capturas = process.env.E2E_CAPTURAS;

async function sinDesborde(page: Page) {
  return page.evaluate(
    () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
  );
}

test.describe('Pantallas de acceso (HU-T01 #59)', () => {
  test('el login tiene la estructura, la marca y los textos del prototipo', async ({
    page,
  }, info) => {
    await page.goto('/ingresar');
    await expect(page).toHaveTitle('Ingresar · Escuela de Prevención');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Bienvenido de nuevo');
    await expect(page.getByText('Ingresa con tu correo o con tu DNI.')).toBeVisible();
    await expect(page.getByLabel('Correo o DNI')).toBeVisible();
    await expect(page.getByLabel('Contraseña o PIN')).toHaveAttribute('type', 'password');
    await expect(page.getByRole('link', { name: '¿Olvidaste tu contraseña?' })).toHaveAttribute(
      'href',
      '/recuperar',
    );
    await expect(page.getByRole('button', { name: 'Ingresar' })).toBeEnabled();
    await expect(
      page.getByText('¿Problemas para ingresar? Escríbenos por WhatsApp al'),
    ).toBeVisible();
    await expect(page.getByRole('link', { name: '949 153 262' })).toHaveAttribute(
      'href',
      'https://wa.me/51949153262',
    );
    const lema = page.getByText('Capacitación que te protege a ti y a tu familia');
    if (info.project.name === 'movil-360') await expect(lema).toBeHidden();
    else await expect(lema).toBeVisible();
    expect(await sinDesborde(page)).toBe(true);
    if (capturas) await page.screenshot({ path: `${capturas}/login-${info.project.name}.png` });
  });

  test('recuperar y restablecer la contraseña caben en la pantalla', async ({ page }, info) => {
    await page.goto('/recuperar');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Recupera tu contraseña');
    await page.getByLabel('Correo').fill('no-es-correo');
    await page.getByRole('button', { name: 'Enviar enlace' }).click();
    await expect(page.getByText('Ingresa un correo válido.')).toBeVisible();
    expect(await sinDesborde(page)).toBe(true);
    if (capturas) await page.screenshot({ path: `${capturas}/recuperar-${info.project.name}.png` });

    await page.goto('/restablecer?token=enlace-de-prueba');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Crea una contraseña nueva');
    await page.getByLabel(/^Contraseña nueva/).fill('corta');
    await page.getByRole('button', { name: 'Guardar contraseña' }).click();
    await expect(
      page.getByText('La contraseña debe tener al menos 8 caracteres, con letras y números.'),
    ).toBeVisible();
    expect(await sinDesborde(page)).toBe(true);
  });

  test('sin sesión, los portales llevan al login', async ({ page }) => {
    await page.goto('/inicio');
    await expect(page).toHaveURL(/\/ingresar$/);
  });
});
