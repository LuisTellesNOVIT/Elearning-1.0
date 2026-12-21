import { expect, test } from '@playwright/test';
import { CLAVE_E2E, correoUnico, crearAndina, crearUsuario } from '../casos/datos.js';
import { iniciarSesionEnNavegador } from '../casos/datos-acceso.js';

// T-89 (#465): cabecera de los portales con la foto o las iniciales y el nombre en un menú
// («Mi perfil» y «Cerrar sesión»), y el menú lateral que se pliega a íconos en escritorio.

test.describe('Cabecera y menú lateral (T-89 #465)', () => {
  test.skip(!process.env.DATABASE_URL, 'Necesita DATABASE_URL con la base de pruebas.');

  test('menú de la cuenta con teclado y menú lateral plegable', async ({ page }, info) => {
    test.setTimeout(90_000);
    const a = await crearAndina();
    const rosa = await crearUsuario(a.empresa, {
      nombres: 'Rosa',
      paterno: 'Huamán',
      sede: a.sedes.lima,
      puesto: a.puestos.soldador,
      email: correoUnico('rosa.huaman'),
      verificado: true,
      clave: CLAVE_E2E,
    });
    await iniciarSesionEnNavegador(page, rosa);
    await page.goto('/inicio');
    const cuenta = page.getByRole('banner').locator('button[aria-haspopup="menu"]');
    await expect(cuenta).toHaveAccessibleName('Rosa Huamán');
    await expect(cuenta).toHaveText(/RH/);
    await expect(cuenta).toHaveAttribute('aria-expanded', 'false');

    // Teclado: abre en la primera opción, Esc cierra y devuelve el foco.
    await cuenta.focus();
    await page.keyboard.press('ArrowDown');
    const menu = page.getByRole('menu', { name: 'Cuenta de Rosa Huamán' });
    await expect(menu).toBeVisible();
    await expect(menu.getByRole('menuitem', { name: 'Mi perfil' })).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(menu.getByRole('menuitem', { name: 'Cerrar sesión' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
    await expect(cuenta).toBeFocused();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
      ),
    ).toBe(true);

    if (info.project.name === 'escritorio') {
      const plegar = page.getByRole('button', { name: 'Ocultar menú' });
      await expect(plegar).toHaveAttribute('aria-expanded', 'true');
      await plegar.click();
      const mostrar = page.getByRole('button', { name: 'Mostrar menú' });
      await expect(mostrar).toHaveAttribute('aria-expanded', 'false');
      const lateral = page.getByRole('complementary', { name: 'Menú del portal' });
      expect((await lateral.boundingBox())?.width).toBeLessThanOrEqual(80);
      // Cada opción conserva su nombre y lo muestra al pasar el mouse.
      const misCursos = lateral.getByRole('link', { name: 'Mis cursos' });
      await misCursos.hover();
      await expect(misCursos.getByText('Mis cursos')).toBeVisible();
      // La elección se recuerda.
      await page.reload();
      await expect(page.getByRole('button', { name: 'Mostrar menú' })).toBeVisible();
      await page.getByRole('button', { name: 'Mostrar menú' }).click();
      await expect(page.getByRole('button', { name: 'Ocultar menú' })).toBeVisible();
      expect((await lateral.boundingBox())?.width).toBeGreaterThan(160);
    } else {
      await expect(page.getByRole('button', { name: /(Ocultar|Mostrar) menú/ })).toBeHidden();
    }

    // «Mi perfil» desde el menú de la cuenta.
    await cuenta.click();
    await menu.getByRole('menuitem', { name: 'Mi perfil' }).click();
    await expect(page).toHaveURL(/\/perfil$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Mi perfil' })).toBeVisible();
  });
});
