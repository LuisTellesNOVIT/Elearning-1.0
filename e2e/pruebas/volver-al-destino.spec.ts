import { expect, test } from '@playwright/test';
import { CLAVE_E2E, correoUnico, crearAndina, crearUsuario } from '../casos/datos.js';

// T-136: el botón de un correo pide ingresar y después continúa en su página, no en Inicio.
test.describe('Volver a la página del correo después de ingresar (T-136)', () => {
  test.skip(!process.env.DATABASE_URL, 'Necesita DATABASE_URL con la base de pruebas.');

  test('abre Certificados sin sesión, ingresa y llega a Certificados', async ({ page }) => {
    const a = await crearAndina();
    const correo = correoUnico('rosa.volver');
    await crearUsuario(a.empresa, {
      nombres: 'Rosa',
      paterno: 'Huamán',
      sede: a.sedes.lima,
      puesto: a.puestos.soldador,
      email: correo,
      verificado: true,
      clave: CLAVE_E2E,
    });
    await page.goto('/certificados');
    await page.waitForURL('**/ingresar');
    await page.getByLabel('Correo o DNI').fill(correo);
    await page.getByRole('textbox', { name: /Contraseña o PIN/ }).fill(CLAVE_E2E);
    await page.getByRole('button', { name: 'Ingresar', exact: true }).click();
    await expect(page).toHaveURL(/\/certificados$/);
    await expect(page.getByRole('heading', { name: 'Mis certificados' }).first()).toBeVisible();
  });
});
