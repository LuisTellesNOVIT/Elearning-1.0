import { expect, type Page, test } from '@playwright/test';
import { contrasteMinimo } from '../casos/contraste.js';
import { CLAVE_E2E, correoUnico, crearAndina, crearUsuario } from '../casos/datos.js';
import { iniciarSesionEnNavegador } from '../casos/datos-acceso.js';
import { certificarEn, matriculaAprobada, sumarDias } from '../casos/datos-certificados.js';
import { trabajadorDe } from '../casos/datos-evaluacion.js';
import { darPuntos } from '../casos/datos-logros.js';
import { crearCursoReporte, hoyLima } from '../casos/datos-reportes.js';

// T-78 (#423, P-178 #431): resumen del trabajador en «Mi perfil» (puntos, cursos y certificados
// vigentes), como el prototipo, en escritorio y en 360 px. El admin sin rol trabajador no lo ve.

const sinDesborde = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

test.describe('Mi perfil · resumen del trabajador (T-78 #423)', () => {
  test.skip(!process.env.DATABASE_URL, 'Necesita DATABASE_URL con la base de pruebas.');

  test('HU-T12 · puntos, cursos y certificados vigentes del trabajador', async ({ page }) => {
    test.setTimeout(120_000);
    const a = await crearAndina();
    const norma = await trabajadorDe(a.empresa, 'Norma', 'Quispe');
    await darPuntos(norma, 'curso_aprobado', 200, 6);
    await darPuntos(norma, 'leccion', 50, 3);
    const sst = await crearCursoReporte(a.empresa, 'Seguridad y Salud en el Trabajo');
    const altura = await crearCursoReporte(a.empresa, 'Trabajos en altura');
    const vigente = await matriculaAprobada({ empresa: a.empresa, usuario: norma, curso: sst.id });
    await certificarEn(vigente, { estado: 'vigente', emitido: sumarDias(hoyLima(), -10) });
    // El vencido no cuenta en «certs.» (P-178 #431), pero su curso sí está en «Mis cursos».
    const vencida = await matriculaAprobada({
      empresa: a.empresa,
      usuario: norma,
      curso: altura.id,
      estado: 'vencido',
    });
    await certificarEn(vencida, {
      estado: 'vencido',
      emitido: sumarDias(hoyLima(), -400),
      vence: sumarDias(hoyLima(), -35),
    });

    await iniciarSesionEnNavegador(page, norma);
    for (const ancho of [1280, 360]) {
      await page.setViewportSize({ width: ancho, height: 800 });
      await page.goto('/perfil');
      const resumen = page.getByLabel('Tu resumen');
      await expect(resumen).toBeVisible();
      // 200 × 6 + 50 × 3 = 1,350 puntos; 2 cursos en «Mis cursos»; 1 certificado vigente.
      const cifra = (c: string) => resumen.locator(`[data-cifra="${c}"]`);
      await expect(cifra('puntos').locator('span').first()).toHaveText('1,350');
      await expect(cifra('cursos').locator('span').first()).toHaveText('2');
      await expect(cifra('certs.').locator('span').first()).toHaveText('1');
      await expect(cifra('certs.')).toHaveAccessibleName(/certificados vigentes/);
      // T-89 (#465): cada cifra abre su detalle sin pedir nada nuevo a la API.
      const pedidos: string[] = [];
      page.on('request', (r) => {
        if (r.url().includes('/v1/')) pedidos.push(r.url());
      });
      await cifra('certs.').click();
      const ventana = page.getByRole('dialog', { name: 'Tus certificados vigentes' });
      await expect(ventana).toBeVisible();
      await expect(ventana).toContainText('Seguridad y Salud en el Trabajo');
      await expect(ventana).not.toContainText('Trabajos en altura');
      await page.keyboard.press('Escape');
      await expect(ventana).toBeHidden();
      await expect(cifra('certs.')).toBeFocused();
      await cifra('cursos').click();
      const cursos = page.getByRole('dialog', { name: 'Tus cursos' });
      await expect(cursos).toContainText('Trabajos en altura');
      await cursos.getByRole('button', { name: 'Cerrar' }).click();
      expect(pedidos).toEqual([]);
      page.removeAllListeners('request');
      expect(await sinDesborde(page)).toBe(true);
      expect(await contrasteMinimo(resumen)).toBeGreaterThanOrEqual(4.5);
    }
  });

  test('RN-SEG · el admin de empresa sin rol trabajador no ve el resumen', async ({ page }) => {
    test.setTimeout(90_000);
    const a = await crearAndina();
    const lucia = await crearUsuario(a.empresa, {
      nombres: 'Lucía',
      paterno: 'Rojas',
      sede: a.sedes.lima,
      email: correoUnico('lucia.rojas'),
      verificado: true,
      clave: CLAVE_E2E,
      roles: [{ clave: 'admin_empresa' }],
    });
    await iniciarSesionEnNavegador(page, lucia);
    await page.goto('/admin/perfil');
    await expect(page.getByRole('region', { name: 'Mis datos' })).toBeVisible();
    await expect(page.getByLabel('Tu resumen')).toHaveCount(0);
  });
});
