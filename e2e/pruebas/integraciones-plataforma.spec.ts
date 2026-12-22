import { expect, type Page, test } from '@playwright/test';
import { contrasteMinimo } from '../casos/contraste.js';
import { bd, CLAVE_E2E, correoUnico, crearAndina, crearUsuario } from '../casos/datos.js';
import { iniciarSesionEnNavegador } from '../casos/datos-acceso.js';
import { superadminEnNavegador } from '../casos/datos-integraciones.js';

// HU-S04 (#75): consola de integraciones del superadmin y «Perfil › Notificaciones» del trabajador
// (P-106 #204), en escritorio y en 360 px (WCAG 2.1 AA). Solo leen: no toman el bloqueo de
// integraciones de los casos CP.

const sinDesborde = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

test.describe('Integraciones de la plataforma (HU-S04 #75)', () => {
  test.skip(!process.env.DATABASE_URL, 'Necesita DATABASE_URL con la base de pruebas.');

  test('la consola muestra las cuatro integraciones, con interruptores y claves enmascaradas', async ({
    page,
  }) => {
    await superadminEnNavegador(page);
    await page.goto('/consola/integraciones');
    await expect(page.getByRole('heading', { level: 1, name: 'Integraciones' })).toBeVisible();
    const lista = page.getByRole('navigation', { name: 'Integraciones' });
    for (const nombre of [
      /Correo electrónico/,
      /WhatsApp Business/,
      /Emifast/,
      /Token de seguridad/,
    ]) {
      await lista.getByRole('button', { name: nombre }).first().click();
      const titulo = page.getByRole('heading', { level: 2, name: nombre });
      await expect(titulo).toBeVisible();
      expect(await sinDesborde(page)).toBe(true);
    }
    // El token de seguridad no se apaga (RN-SEG-04) y la vigencia se edita.
    await expect(page.getByLabel('Vigencia del código (minutos)')).toBeVisible();
    await lista.getByRole('button', { name: /Correo electrónico/ }).click();
    const interruptor = page.getByRole('switch', {
      name: 'Activar o desactivar Correo electrónico',
    });
    await expect(interruptor).toBeVisible();
    expect(await contrasteMinimo(page.getByRole('heading', { level: 2 }))).toBeGreaterThanOrEqual(
      4.5,
    );
    await expect(page.getByText('re_')).toHaveCount(0);
  });

  test('el trabajador ve «Acepto recibir mensajes por WhatsApp» con su celular sin editar', async ({
    page,
  }) => {
    const andina = await crearAndina();
    const id = await crearUsuario(andina.empresa, {
      nombres: 'Norma',
      paterno: 'Quispe',
      email: correoUnico('norma'),
      verificado: true,
      clave: CLAVE_E2E,
    });
    await bd().usuario.update({ where: { id }, data: { celular: '+51987003003' } });
    await iniciarSesionEnNavegador(page, id);
    await page.goto('/perfil');
    await expect(page.getByRole('heading', { level: 1, name: 'Mi perfil' })).toBeVisible();
    // HU-T12 (#89), T-89 (#465): «Notificaciones» muestra el celular sin editar (una línea, sin
    // campo); se edita en «Contacto».
    const notificaciones = page.getByRole('region', { name: 'Notificaciones' });
    await expect(notificaciones.locator('[data-celular-notificaciones]')).toContainText(
      '+51987003003',
    );
    await expect(notificaciones.getByRole('textbox')).toHaveCount(0);
    const interruptor = notificaciones.getByRole('switch', {
      name: 'Acepto recibir mensajes por WhatsApp',
    });
    await expect(interruptor).toHaveAttribute('aria-checked', 'false');
    await interruptor.click();
    await expect(interruptor).toHaveAttribute('aria-checked', 'true');
    // T-111 (#518): el estado dice desde cuándo.
    await expect(notificaciones.getByText(/^Activo desde el \d{2}\/\d{2}\/\d{4}/)).toBeVisible();
    expect(await sinDesborde(page)).toBe(true);
    const u = await bd().usuario.findUniqueOrThrow({ where: { id } });
    expect(u.acepta_whatsapp).toBe(true);
    expect(u.whatsapp_registrado_por).toBe(id);
  });
});
