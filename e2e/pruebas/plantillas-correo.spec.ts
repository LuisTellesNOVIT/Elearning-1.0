import { expect, type Page, test } from '@playwright/test';
import { crearAndina } from '../casos/datos.js';
import { iniciarSesionEnNavegador } from '../casos/datos-acceso.js';
import { superadminEnNavegador } from '../casos/datos-integraciones.js';

// T-135 (#562): pantalla «Plantillas de correo» contra la API real, en escritorio y en 360 px.
// RN-NOT-08 (texto solo NOVIT; estado y días por empresa), RN-NOT-09 y RN-NOT-10. No apaga el modo de
// pruebas ni pide un correo de prueba.

const sinDesborde = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

const abrir = async (page: Page, ruta: string) => {
  await page.goto(ruta);
  await expect(page.getByRole('heading', { level: 1, name: 'Plantillas de correo' })).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByRole('tablist', { name: 'Plantillas por rol' })).toBeVisible();
};

const elegir = (page: Page, nombre: string) =>
  page
    .getByRole('list', { name: 'Plantillas' })
    .getByRole('button', { name: new RegExp(`^${nombre}`) })
    .first()
    .click();

test.describe('Plantillas de correo (T-135 #562)', () => {
  test.skip(!process.env.DATABASE_URL, 'Necesita DATABASE_URL con la base de pruebas.');

  test('RN-NOT-08 y RN-NOT-09: el admin de empresa desactiva un aviso y cambia los días, sin editar el texto', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    const a = await crearAndina();
    await iniciarSesionEnNavegador(page, a.maria);
    await abrir(page, '/admin/plantillas-correo');
    await expect(page.getByRole('switch', { name: 'Modo de pruebas' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Historial de cambios' })).toHaveCount(0);
    await expect(page.getByRole('tab', { name: /Superadmin/ })).toHaveCount(0);

    const interruptor = page.getByRole('switch', { name: 'Enviar «Ruta completada»' });
    await expect(interruptor).toBeChecked();
    await interruptor.click();
    await expect(interruptor).not.toBeChecked();

    await elegir(page, 'Curso por vencer');
    await expect(page.getByLabel('Asunto')).toHaveCount(0);
    const dias = page.getByLabel('días antes de la fecha límite');
    await dias.fill('91');
    await expect(page.getByText('Los días van de 1 a 90.')).toBeVisible();
    await dias.fill('5');
    await page.getByRole('button', { name: 'Guardar cambios' }).click();
    await expect(page.getByText('Se guardaron los cambios de «Curso por vencer».')).toBeVisible();
    expect(await sinDesborde(page)).toBe(true);

    await page.reload();
    await expect(interruptor).not.toBeChecked({ timeout: 30_000 });
    await elegir(page, 'Curso por vencer');
    await expect(dias).toHaveValue('5');
  });

  test('RN-NOT-08: el superadmin edita el texto, lo ve en la vista previa y vuelve al original', async ({
    page,
  }, info) => {
    test.skip(info.project.name !== 'escritorio', 'Cambia un texto de toda la plataforma.');
    test.setTimeout(90_000);
    await superadminEnNavegador(page);
    await abrir(page, '/consola/plantillas-correo');
    await page.getByRole('tab', { name: /Superadmin NOVIT/ }).click();
    await elegir(page, 'Empresa sin admin');

    const mensaje = page.getByLabel('Mensaje');
    const guardar = page.getByRole('button', { name: 'Guardar cambios' });
    const original = await mensaje.inputValue();
    await mensaje.fill('Prueba {{apodo}}');
    await expect(page.getByText('{{apodo}} no existe en este correo.')).toBeVisible();
    await expect(guardar).toBeDisabled();

    await mensaje.fill('Texto de la prueba e2e.');
    // La CSP deja ver el correo en su marco.
    await expect(
      page.frameLocator('iframe[title^="Vista previa de"]').getByText('Texto de la prueba e2e.'),
    ).toHaveCount(2); // en el cuerpo y en el texto oculto de la bandeja
    await guardar.click();
    await expect(page.getByText('Se guardaron los cambios de «Empresa sin admin».')).toBeVisible();

    await page.getByRole('button', { name: 'Volver al original' }).click();
    await page.getByRole('button', { name: 'Sí, volver al original' }).click();
    await expect(mensaje).toHaveValue(original);

    await page.getByRole('button', { name: 'Historial de cambios' }).click();
    await expect(page.getByRole('dialog', { name: 'Historial de cambios' })).toContainText(
      'volvió al original «Empresa sin admin»',
    );
  });

  test('RN-NOT-10: el superadmin ve el modo de pruebas y las fijas con candado, sin desborde', async ({
    page,
  }) => {
    await superadminEnNavegador(page);
    await abrir(page, '/consola/plantillas-correo');
    await expect(page.getByRole('switch', { name: 'Modo de pruebas' })).toBeChecked();
    await expect(page.getByLabel('Correo que recibe todo')).toBeVisible();
    await expect(page.getByRole('switch', { name: 'Enviar «Enlace de activación»' })).toHaveCount(
      0,
    );
    await page.getByRole('button', { name: 'Computadora' }).click();
    expect(await sinDesborde(page)).toBe(true);
  });
});
