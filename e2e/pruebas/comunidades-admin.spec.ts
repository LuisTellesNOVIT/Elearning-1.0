import { expect, type Page, test } from '@playwright/test';
import { contrasteMinimo } from '../casos/contraste.js';
import { bd, CLAVE_E2E, correoUnico, crearAndina, crearUsuario } from '../casos/datos.js';
import { api, iniciarSesionEnNavegador, tokenDe } from '../casos/datos-acceso.js';

// T-50 (#361, P-166 #351 punto 11): «Comunidades» del portal de administración en escritorio y en
// 360 px, sin desborde horizontal y con contraste AA (WCAG 2.1): lista con el % de lectura del último
// anuncio, detalle con miembros y moderadores y la cola de contenido reportado. El supervisor solo ve
// la cola de su sede y el admin de otra empresa no ve la comunidad (404, decisión #9).

const sinDesborde = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

async function persona(
  empresa: string,
  sede: string,
  nombres: string,
  paterno: string,
  roles: { clave: string; sede?: string }[] = [{ clave: 'trabajador' }],
) {
  return crearUsuario(empresa, {
    nombres,
    paterno,
    sede,
    email: correoUnico(nombres.toLowerCase()),
    verificado: true,
    clave: CLAVE_E2E,
    roles,
  });
}

test.describe('Comunidades del admin (T-50 #361)', () => {
  test.skip(!process.env.DATABASE_URL, 'Necesita DATABASE_URL con la base de pruebas.');

  test('lista, detalle y contenido reportado en escritorio y en 360 px; supervisor y otra empresa', async ({
    page,
  }) => {
    test.setTimeout(150_000);
    const a = await crearAndina();
    const lima = a.sedes.lima;
    const norma = await persona(a.empresa, lima, 'Norma', 'Quispe');
    const juan = await persona(a.empresa, lima, 'Juan', 'Pérez');
    const carla = await persona(a.empresa, lima, 'Carla', 'Huamán');
    const luis = await persona(a.empresa, lima, 'Luis', 'Rojas');
    const rosa = await persona(a.empresa, lima, 'Rosa', 'Delgado', [
      { clave: 'supervisor', sede: lima },
    ]);
    const admin = await tokenDe(a.maria);

    // Una cerrada de tema con 4 miembros y una de sede (RN-COM-09).
    const crear = async (cuerpo: Record<string, unknown>) => {
      const r = await api('POST', '/comunidades', { token: admin, cuerpo });
      expect(r.estado, JSON.stringify(r.cuerpo)).toBe(201);
      return String(r.cuerpo.id);
    };
    const brigada = await crear({
      nombre: 'Brigada de emergencias',
      descripcion: 'Simulacros, primeros auxilios y evacuación.',
      tipo: 'tema',
      abierta: false,
    });
    const sedeLima = await crear({ nombre: 'Planta Lima', tipo: 'sede', sede_id: lima });
    for (const u of [norma, juan, carla, luis]) {
      const r = await api('POST', `/comunidades/${brigada}/miembros`, {
        token: admin,
        cuerpo: { usuario_id: u },
      });
      expect(r.estado, JSON.stringify(r.cuerpo)).toBe(201);
    }
    // Anuncio con confirmación leído por 1 de 4 (RN-COM-06: 25 %).
    const anuncio = await api('POST', `/comunidades/${brigada}/publicaciones`, {
      token: admin,
      cuerpo: { tipo: 'anuncio', texto: 'Simulacro de sismo el viernes a las 10:00.' },
    });
    expect(anuncio.estado, JSON.stringify(anuncio.cuerpo)).toBe(201);
    await api('POST', `/publicaciones/${String(anuncio.cuerpo.id)}/lectura`, {
      token: await tokenDe(norma),
    });
    // Una práctica en la comunidad de Planta Lima oculta por 3 reportes (RN-COM-07).
    const practica = await api('POST', `/comunidades/${sedeLima}/publicaciones`, {
      token: await tokenDe(norma),
      cuerpo: { tipo: 'practica', texto: 'Así ordené mi zona de trabajo.' },
    });
    expect(practica.estado, JSON.stringify(practica.cuerpo)).toBe(201);
    for (const u of [juan, carla, luis]) {
      const r = await api('POST', '/reportes-contenido', {
        token: await tokenDe(u),
        cuerpo: { publicacion_id: String(practica.cuerpo.id), motivo: 'spam' },
      });
      expect(r.estado, JSON.stringify(r.cuerpo)).toBe(201);
    }

    await iniciarSesionEnNavegador(page, a.maria);
    for (const ancho of [1280, 360]) {
      await page.setViewportSize({ width: ancho, height: 800 });
      await page.goto('/admin/comunidades');
      await expect(page.getByRole('heading', { name: 'Comunidades', level: 1 })).toBeVisible();
      const fila = page.getByRole('row', { name: /Brigada de emergencias/ });
      await expect(fila).toContainText('Tema · cerrada');
      await expect(fila).toContainText('25 %');
      await expect(page.getByRole('row', { name: /Planta Lima/ })).toContainText(
        'Sede · Planta Lima',
      );
      expect(await sinDesborde(page)).toBe(true);
      expect(await contrasteMinimo(page.locator('main'))).toBeGreaterThanOrEqual(4.5);

      await page.getByRole('tab', { name: 'Contenido reportado' }).click();
      const cola = page.getByRole('list', { name: 'Contenido reportado' });
      await expect(cola).toContainText('Publicación de Norma Quispe');
      await expect(cola).toContainText('3 reportes abiertos: Spam o publicidad');
      await expect(
        cola.getByRole('button', { name: 'Mantener oculto: publicación de Norma Quispe' }),
      ).toBeVisible();
      expect(await sinDesborde(page)).toBe(true);
      expect(await contrasteMinimo(page.locator('main'))).toBeGreaterThanOrEqual(4.5);

      await page.goto(`/admin/comunidades/${brigada}`);
      await expect(
        page.getByRole('heading', { name: 'Brigada de emergencias', level: 2 }),
      ).toBeVisible();
      await expect(page.getByLabel('Agregar miembro')).toBeVisible();
      await expect(page.getByRole('row', { name: /Carla Huamán/ })).toBeVisible();
      await expect(page.getByRole('list', { name: 'Anuncios de la comunidad' })).toContainText(
        '25 % de lectura · 1 de 4 miembros',
      );
      expect(await sinDesborde(page)).toBe(true);
      expect(await contrasteMinimo(page.locator('main'))).toBeGreaterThanOrEqual(4.5);
    }

    // «Mantener oculto» deja oculta la práctica para todos menos su autora (RN-COM-07).
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/admin/comunidades');
    await page.getByRole('tab', { name: 'Contenido reportado' }).click();
    await page
      .getByRole('button', { name: 'Mantener oculto: publicación de Norma Quispe' })
      .click();
    await expect(
      page.getByText('Listo: el contenido queda oculto para todos menos su autor.'),
    ).toBeVisible();
    await expect(page.getByText('No hay contenido reportado pendiente de revisión.')).toBeVisible();
    expect(
      await bd().reporteContenido.count({
        where: { publicacion_id: String(practica.cuerpo.id), estado: 'revisado' },
      }),
    ).toBe(3);

    // El supervisor de Planta Lima: «Comunidades» solo con la cola de moderación (P-158).
    await page.context().clearCookies();
    await iniciarSesionEnNavegador(page, rosa);
    await page.goto('/admin/comunidades');
    await expect(page.getByRole('heading', { name: 'Contenido reportado' })).toBeVisible();
    await expect(page.getByRole('tab')).toHaveCount(0);
    await expect(page.getByRole('button', { name: '+ Nueva comunidad' })).toHaveCount(0);
    await expect(
      page.getByRole('navigation').getByRole('link', { name: 'Comunidades' }).first(),
    ).toBeVisible();

    // Admin de otra empresa: la comunidad de Andina no existe para él (404, decisión #9).
    const otra = await crearAndina();
    await page.context().clearCookies();
    await iniciarSesionEnNavegador(page, otra.maria);
    await page.goto(`/admin/comunidades/${brigada}`);
    await expect(page.getByRole('alert')).toBeVisible();
    await expect(page.getByText('Brigada de emergencias')).toHaveCount(0);
  });
});
