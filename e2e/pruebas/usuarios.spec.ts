import { expect, test } from '@playwright/test';
import { crearAndina } from '../casos/datos.js';
import { iniciarSesionEnNavegador } from '../casos/datos-acceso.js';

// HU-A02 (#60): la pantalla Usuarios del portal de administración, en escritorio y en 360 px.
test.describe('Administración de usuarios (HU-A02 #60)', () => {
  test.skip(!process.env.DATABASE_URL, 'Necesita DATABASE_URL con la base de pruebas.');

  test('muestra la lista, las pestañas y el formulario sin desborde horizontal', async ({
    page,
  }) => {
    const andina = await crearAndina();
    await iniciarSesionEnNavegador(page, andina.maria);
    await page.goto('/admin/usuarios');

    await expect(page.getByRole('heading', { name: 'Usuarios', level: 1 })).toBeVisible();
    for (const nombre of ['Usuarios', 'Sedes, áreas y puestos', 'Roles y permisos']) {
      await expect(page.getByRole('tab', { name: nombre })).toBeVisible();
    }
    await expect(page.getByRole('cell', { name: /María Fuentes/ }).first()).toBeVisible();
    const sinDesborde = () =>
      page.evaluate(
        () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
      );
    expect(await sinDesborde()).toBe(true);

    await page.getByRole('button', { name: '+ Crear usuario' }).click();
    await expect(page.getByRole('heading', { name: 'Nuevo usuario' })).toBeVisible();
    expect(await sinDesborde()).toBe(true);
    await page.getByRole('button', { name: 'Cancelar' }).click();

    await page.getByRole('tab', { name: 'Sedes, áreas y puestos' }).click();
    await expect(
      page.getByRole('tabpanel', { name: 'Sedes, áreas y puestos' }).getByText('Planta Lima'),
    ).toBeVisible();
    expect(await sinDesborde()).toBe(true);

    await page.getByRole('tab', { name: 'Roles y permisos' }).click();
    await expect(page.getByRole('heading', { name: 'Admin empresa' })).toBeVisible();
    expect(await sinDesborde()).toBe(true);
  });
});
