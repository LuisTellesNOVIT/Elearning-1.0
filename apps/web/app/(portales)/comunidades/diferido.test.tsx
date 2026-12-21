import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Publicacion } from '../../../lib/comunidades';
import { apiConError } from '../../../pruebas/api-falsa';
import { COMUNIDAD, comunidadDePrueba } from '../../../pruebas/curso-falso';
import { PantallaComunidades } from './pantalla-comunidades';

/**
 * T-97 (#482, P-173): en 3G con la CPU ×4, Comunidades no calcula el diseño de las tarjetas ni del
 * resumen que quedan fuera de la pantalla (`content-visibility: auto`, clase `diferido`). Con una
 * publicación destacada (enlace de la campana) no se difiere el feed: la pantalla se desplaza hasta
 * ella y las alturas estimadas de las tarjetas anteriores la moverían.
 */

vi.mock('../../../components/portal-con-sesion', () => import('../../../pruebas/api-falsa'));
vi.mock('../../../lib/sesion', async (original) => ({
  ...(await original<object>()),
  tokenVigente: () => Promise.resolve({ token: 'token-de-prueba', tokens: {} }),
}));

afterEach(() => {
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

const publicacion = (id: string): Publicacion => ({
  id,
  comunidad_id: COMUNIDAD,
  tipo: 'pregunta',
  autor: { id: 'u1', nombre: 'Rosa Delgado', iniciales: 'RD', distintivo: null },
  texto: `¿Cada cuánto se revisa el arnés? (${id})`,
  estado: 'publicada',
  creado_en: '2026-12-15T15:00:00.000Z',
  imagen_url: null,
  curso: null,
  resuelta: false,
  mejor_respuesta_id: null,
  utiles: 0,
  marque_util: false,
  total_comentarios: 0,
  comentarios: [],
  encuesta: null,
  evento: null,
  anuncio: null,
  propia: false,
  puede_eliminar: false,
  puede_reportar: true,
  reportada: false,
});

async function abrir() {
  const comunidad = comunidadDePrueba();
  const datos = [publicacion('p1'), publicacion('p2')];
  apiConError(403, {
    [`/comunidades/${COMUNIDAD}/publicaciones`]: { comunidad, datos, total: 2, conteos: {} },
    '/comunidades/ranking': { datos: [] },
    '/comunidades': { datos: [comunidad] },
  });
  render(<PantallaComunidades />);
  return screen.findByRole('list', { name: `Publicaciones de ${comunidad.nombre}` });
}

describe('Comunidades · diseño diferido fuera de la pantalla (T-97 #482, P-173)', () => {
  it('T-97: el feed y el resumen lateral llevan la clase diferido', async () => {
    const feed = await abrir();
    expect(feed.className).toMatch(/diferido/);
    expect(
      screen.getByRole('complementary', { name: 'Resumen de la comunidad' }).className,
    ).toMatch(/diferido/);
  });

  it('T-97: con una publicación destacada (enlace de la campana) el feed no se difiere', async () => {
    // jsdom no implementa scrollIntoView (la pantalla se desplaza hasta la destacada).
    const desplazar = vi.fn();
    Element.prototype.scrollIntoView = desplazar;
    window.history.replaceState(null, '', `/comunidades?comunidad=${COMUNIDAD}&publicacion=p2`);
    const feed = await abrir();
    expect(feed.className).not.toMatch(/diferido/);
    await vi.waitFor(() => {
      expect(desplazar).toHaveBeenCalled();
    });
  });
});
