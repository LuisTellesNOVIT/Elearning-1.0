import { expect, type Page, test } from '@playwright/test';
import { contrasteMinimo } from '../casos/contraste.js';
import { bd, crearAndina } from '../casos/datos.js';
import { api, iniciarSesionEnNavegador, tokenDe } from '../casos/datos-acceso.js';
import { trabajadorDe } from '../casos/datos-evaluacion.js';

// HU-T09 (#87): Comunidades del trabajador en escritorio y en 360 px, sin desborde horizontal y con
// contraste AA (WCAG 2.1): compositor, pestañas, una pregunta con respuesta, encuesta, evento,
// anuncio y el ranking. El menú lateral y el inferior llevan a /comunidades (antes daban 404).
// #353: con 3 comunidades o más la fila de comunidades se desplaza dentro de su franja y la página
// no pasa de 360 px.

const sinDesborde = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

test.describe('Comunidades (HU-T09 #87)', () => {
  test.skip(!process.env.DATABASE_URL, 'Necesita DATABASE_URL con la base de pruebas.');

  test('Comunidades en escritorio y en 360 px, con 3 comunidades sin desborde (#353)', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const a = await crearAndina();
    // Los dos en Planta Lima: miembros de la comunidad de su sede (RN-COM-09).
    const norma = await trabajadorDe(a.empresa, 'Norma', 'Quispe');
    const juan = await trabajadorDe(a.empresa, 'Juan', 'Pérez');
    await bd().usuario.updateMany({
      where: { id: { in: [norma, juan] } },
      data: { sede_id: a.sedes.lima },
    });
    const admin = await tokenDe(a.maria);
    const c = await api('POST', '/comunidades', {
      token: admin,
      cuerpo: { nombre: 'Planta Lima', tipo: 'sede', sede_id: a.sedes.lima },
    });
    expect(c.estado, JSON.stringify(c.cuerpo)).toBe(201);
    // #353: dos comunidades de tema abiertas más (RN-COM-09: todos los activos son miembros), para
    // que Norma esté en 3 y la fila de comunidades no quepa en 360 px. Van después de «Planta Lima»
    // en el orden alfabético, así que esa sigue siendo la elegida al entrar.
    for (const nombre of ['Respuesta ante emergencias', 'Seguridad en planta']) {
      const t = await api('POST', '/comunidades', {
        token: admin,
        cuerpo: { nombre, tipo: 'tema', abierta: true },
      });
      expect(t.estado, JSON.stringify(t.cuerpo)).toBe(201);
    }
    const ruta = `/comunidades/${String(c.cuerpo.id)}/publicaciones`;
    const publicar = async (token: string, cuerpo: Record<string, unknown>) => {
      const r = await api('POST', ruta, { token, cuerpo });
      expect(r.estado, JSON.stringify(r.cuerpo)).toBe(201);
      return String(r.cuerpo.id);
    };
    const pregunta = await publicar(await tokenDe(juan), {
      tipo: 'pregunta',
      texto: '¿Cada cuánto se inspecciona el arnés de cuerpo entero?',
    });
    await api('POST', `/publicaciones/${pregunta}/comentarios`, {
      token: await tokenDe(norma),
      cuerpo: { texto: 'Antes de cada uso y una inspección formal cada 6 meses.' },
    });
    await publicar(await tokenDe(norma), {
      tipo: 'encuesta',
      texto: '¿Qué EPP te incomoda más en el turno?',
      opciones: ['Casco', 'Lentes', 'Guantes'],
    });
    await publicar(admin, {
      tipo: 'evento',
      texto: 'Simulacro de evacuación por sismo',
      evento_fecha: new Date(Date.now() + 3 * 86_400_000).toISOString(),
      evento_lugar: 'Patio central',
      evento_cupos: 40,
    });
    await publicar(admin, {
      tipo: 'anuncio',
      texto: 'Nuevo procedimiento de bloqueo y etiquetado.',
    });

    await iniciarSesionEnNavegador(page, norma);
    for (const ancho of [1280, 360]) {
      await page.setViewportSize({ width: ancho, height: 800 });
      await page.goto('/comunidades');
      await expect(page.getByRole('heading', { name: 'Comunidades', level: 1 })).toBeVisible();
      await expect(
        page.getByRole('heading', { name: 'Publicar en Planta Lima como' }),
      ).toBeVisible();
      const chips = page.getByRole('navigation', { name: 'Tus comunidades' }).getByRole('button');
      await expect(chips).toHaveCount(3);
      await expect(page.getByRole('tablist', { name: 'Filtrar publicaciones' })).toBeVisible();
      await expect(page.locator(`#publicacion-${pregunta}`)).toContainText('Sin responder');
      await expect(page.getByRole('button', { name: 'Asistiré' })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Confirmar lectura' })).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Ranking de participación' })).toBeVisible();
      await expect(page.getByRole('list', { name: 'Ranking de participación' })).toContainText(
        'Norma Quispe (tú)',
      );
      expect(await sinDesborde(page)).toBe(true);
      if (ancho === 360) {
        // #353: la fila de comunidades no cabe y se desplaza dentro de su propia franja.
        const fila = page.getByRole('navigation', { name: 'Tus comunidades' }).getByRole('list');
        expect(await fila.evaluate((ul) => ul.scrollWidth > ul.clientWidth)).toBe(true);
        await chips.last().scrollIntoViewIfNeeded();
        expect(await sinDesborde(page)).toBe(true);
      }
      expect(await contrasteMinimo(page.locator('main'))).toBeGreaterThanOrEqual(4.5);
    }
  });
});
