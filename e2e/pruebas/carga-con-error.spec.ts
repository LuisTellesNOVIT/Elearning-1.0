import { expect, test } from '@playwright/test';
import { CLAVE_E2E, correoUnico, crearAndina, crearUsuario } from '../casos/datos.js';
import { iniciarSesionEnNavegador } from '../casos/datos-acceso.js';

// #343: un supervisor que llega por la URL a pantallas del admin que no están en su menú recibe 403
// `SIN_PERMISO` en la primera carga. La pantalla muestra solo la alerta, sin un «Cargando…» que no
// termina (aria-busy), como Cursos o Rutas.

const PANTALLAS = [
  { ruta: '/admin/scorm', titulo: 'Contenido SCORM', cargando: 'Cargando paquetes SCORM…' },
  {
    ruta: '/admin/automatizaciones',
    titulo: 'Automatizaciones',
    cargando: 'Cargando automatizaciones…',
  },
  { ruta: '/admin/certificados', titulo: 'Certificados', cargando: 'Cargando certificados…' },
];

test.describe('Primera carga con error en el admin (#343)', () => {
  test.skip(!process.env.DATABASE_URL, 'Necesita DATABASE_URL con la base de pruebas.');

  test('el supervisor ve la alerta del 403, sin «Cargando…»', async ({ page }) => {
    const a = await crearAndina();
    const supervisora = await crearUsuario(a.empresa, {
      nombres: 'Rosa',
      paterno: 'Huamán',
      sede: a.sedes.lima,
      email: correoUnico('rosa'),
      verificado: true,
      clave: CLAVE_E2E,
      roles: [{ clave: 'supervisor', sede: a.sedes.lima }, { clave: 'trabajador' }],
    });
    await iniciarSesionEnNavegador(page, supervisora);

    for (const p of PANTALLAS) {
      await page.goto(p.ruta);
      await expect(page.getByRole('heading', { name: p.titulo, level: 1 })).toBeVisible();
      await expect(
        page.getByText('No tienes permiso para realizar esta acción.').first(),
      ).toBeVisible();
      await expect(page.getByText(p.cargando)).toHaveCount(0);
      await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
    }
  });
});
