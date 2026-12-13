import { expect, test } from '@playwright/test';
import { bd, CLAVE_E2E, correoUnico, crearAndina, crearUsuario } from '../casos/datos.js';
import { iniciarSesionEnNavegador } from '../casos/datos-acceso.js';

// T-14 (#143, hallazgo B3): dos pestañas del portal que renuevan la sesión a la vez no la cierran.
// La web rota el refresh de a una pestaña por vez (Web Locks) y la API no revoca las sesiones
// cuando otra pestaña perdió la carrera dentro del margen de gracia (RN-SEG-09).
test.describe('Sesión en varias pestañas (#143, B3)', () => {
  test.skip(!process.env.DATABASE_URL, 'Necesita DATABASE_URL con la base de pruebas.');

  test('RN-SEG-09: dos pestañas que cargan el portal a la vez siguen con la sesión', async ({
    page,
    context,
  }) => {
    const andina = await crearAndina();
    const rosa = await crearUsuario(andina.empresa, {
      nombres: 'Rosa',
      paterno: 'Quispe',
      sede: andina.sedes.lima,
      puesto: andina.puestos.soldador,
      email: correoUnico('rosa.quispe'),
      clave: CLAVE_E2E,
    });
    await iniciarSesionEnNavegador(page, rosa);
    const otra = await context.newPage();

    // Varias recargas simultáneas: cada una pide POST /auth/refresh al cargar.
    for (let vuelta = 0; vuelta < 3; vuelta++) {
      await Promise.all([page.goto('/inicio'), otra.goto('/inicio')]);
      for (const pestana of [page, otra]) {
        await expect(pestana.getByRole('heading', { level: 1, name: 'Inicio' })).toBeVisible();
        await expect(pestana).toHaveURL(/\/inicio$/);
      }
    }
    expect(await bd().sesionAcceso.count({ where: { usuario_id: rosa, revocada_en: null } })).toBe(
      1,
    );
  });
});
