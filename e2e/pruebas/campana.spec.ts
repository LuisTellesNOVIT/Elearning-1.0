import { expect, type Page, test } from '@playwright/test';
import { contrasteMinimo } from '../casos/contraste.js';
import { CLAVE_E2E, correoUnico, crearAndina, crearUsuario } from '../casos/datos.js';
import { bd, iniciarSesionEnNavegador } from '../casos/datos-acceso.js';

// T-24 (#193): campana de notificaciones en la cabecera de los portales (07 §12), con
// GET /me/notificaciones y PATCH /me/notificaciones/{id}/leida, en 1280 y 360 px (WCAG 2.1 AA).
// «Marcar todo como leído» marca una por una las que se ven (P-126 #227, punto 1).

const sinDesborde = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

const avisar = (usuario: string, titulo: string, tipo: string, minutos: number) =>
  bd().notificacion.create({
    data: {
      usuario_id: usuario,
      tipo,
      titulo,
      enlace: '/mis-cursos',
      creado_en: new Date(Date.now() - minutos * 60_000),
    },
  });

test.describe('Campana de notificaciones (T-24 #193)', () => {
  test.skip(!process.env.DATABASE_URL, 'Necesita DATABASE_URL con la base de pruebas.');

  // Corre en los proyectos «escritorio» (1280 px) y «movil-360».
  test('el trabajador ve y marca sus notificaciones', async ({ page }) => {
    const ancho = page.viewportSize()?.width ?? 1280;
    const andina = await crearAndina();
    const norma = await crearUsuario(andina.empresa, {
      nombres: 'Norma',
      paterno: 'Quispe',
      email: correoUnico('norma'),
      verificado: true,
      clave: CLAVE_E2E,
      roles: [{ clave: 'trabajador' }],
    });
    await avisar(
      norma,
      'Tu certificado de Uso correcto de EPP vence en 12 días.',
      'vencimiento',
      60,
    );
    await avisar(norma, 'Te reenviamos tu certificado de Trabajo en altura.', 'certificado', 10);
    // De otra persona de la misma empresa: no se ve.
    await avisar(andina.maria, 'Aviso de María', 'reporte', 5);

    await iniciarSesionEnNavegador(page, norma);
    await page.goto('/inicio');
    const boton = page.getByRole('button', { name: 'Notificaciones, 2 sin leer' });
    await expect(boton).toBeVisible();
    const caja = await boton.boundingBox();
    // Objetivo táctil de 44 px (WCAG 2.5.5 como referencia del proyecto).
    expect(caja?.width).toBeGreaterThanOrEqual(44);
    expect(caja?.height).toBeGreaterThanOrEqual(44);

    // Se abre con el teclado.
    await boton.focus();
    await page.keyboard.press('Enter');
    const panel = page.getByRole('region', { name: 'Notificaciones' });
    await expect(panel).toBeVisible();
    await expect(panel.getByRole('listitem')).toHaveCount(2);
    await expect(panel.getByRole('listitem').first()).toContainText('Trabajo en altura');
    await expect(panel).not.toContainText('Aviso de María');
    await expect(panel.getByText('Vencimiento')).toBeVisible();
    expect(await contrasteMinimo(panel)).toBeGreaterThanOrEqual(4.5);
    // El panel entra completo en la pantalla y la página no se desborda.
    const p = await panel.boundingBox();
    expect(p?.x ?? -1).toBeGreaterThanOrEqual(0);
    expect((p?.x ?? 0) + (p?.width ?? 0)).toBeLessThanOrEqual(ancho);
    expect(await sinDesborde(page)).toBe(true);

    // Escape cierra y devuelve el foco al botón.
    await page.keyboard.press('Escape');
    await expect(panel).toBeHidden();
    await expect(boton).toBeFocused();

    await boton.click();
    await panel.getByRole('button', { name: 'Marcar todo como leído' }).click();
    await expect(page.getByRole('button', { name: 'Notificaciones', exact: true })).toBeVisible();
    await expect
      .poll(() => bd().notificacion.count({ where: { usuario_id: norma, leida_en: null } }))
      .toBe(0);
    expect(
      await bd().notificacion.count({ where: { usuario_id: andina.maria, leida_en: null } }),
    ).toBe(1);
  });

  test('la campana también está en el portal de administración', async ({ page }) => {
    const andina = await crearAndina();
    await avisar(
      andina.maria,
      '14 certificados por vencer en Empresa Andina S.A.C.',
      'vencimiento',
      3,
    );
    await iniciarSesionEnNavegador(page, andina.maria);
    await page.goto('/admin/tablero');
    const boton = page.getByRole('button', { name: 'Notificaciones, 1 sin leer' });
    await boton.click();
    const enlace = page.getByRole('link', { name: /14 certificados por vencer/ });
    await expect(enlace).toHaveAttribute('href', '/mis-cursos');
    await enlace.click();
    await expect
      .poll(() => bd().notificacion.count({ where: { usuario_id: andina.maria, leida_en: null } }))
      .toBe(0);
  });
});
