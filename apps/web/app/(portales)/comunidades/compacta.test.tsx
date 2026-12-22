import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Comentario, Publicacion } from '../../../lib/comunidades';
import { apiConError } from '../../../pruebas/api-falsa';
import { COMUNIDAD, comunidadDePrueba } from '../../../pruebas/curso-falso';
import { PantallaComunidades } from './pantalla-comunidades';

/** T-107 (#511): la pantalla muestra lo esencial y el resto se abre a pedido. */

vi.mock('../../../components/portal-con-sesion', () => import('../../../pruebas/api-falsa'));
vi.mock('../../../lib/sesion', async (original) => ({
  ...(await original<object>()),
  tokenVigente: () => Promise.resolve({ token: 'token-de-prueba', tokens: {} }),
}));

afterEach(() => {
  vi.unstubAllGlobals();
});

const autor = { id: 'u1', nombre: 'Rosa Delgado', iniciales: 'RD', distintivo: null };

const comentario = (id: string, mejor = false): Comentario => ({
  id,
  padre_id: null,
  autor,
  texto: `Respuesta ${id}`,
  estado: 'publicada',
  creado_en: '2026-12-15T15:00:00.000Z',
  es_mejor_respuesta: mejor,
  propio: false,
  puede_eliminar: false,
  puede_reportar: true,
  reportado: false,
  puede_marcar_mejor: false,
  respuestas: [],
});

const PREGUNTA: Publicacion = {
  id: 'p1',
  comunidad_id: COMUNIDAD,
  tipo: 'pregunta',
  autor,
  texto: '¿Cada cuánto se revisa el arnés?',
  estado: 'publicada',
  creado_en: '2026-12-15T15:00:00.000Z',
  imagen_url: 'https://archivos.prueba/foto.jpg',
  curso: null,
  resuelta: true,
  mejor_respuesta_id: 'uno',
  utiles: 2,
  marque_util: false,
  total_comentarios: 3,
  comentarios: [comentario('uno', true), comentario('dos'), comentario('tres')],
  encuesta: null,
  evento: null,
  anuncio: null,
  propia: false,
  puede_eliminar: true,
  puede_reportar: true,
  reportada: false,
};

const RANKING = Array.from({ length: 8 }, (_, i) => ({
  posicion: i + 1,
  nombre: `Persona ${String(i + 1)}`,
  sede: null,
  puntos: 80 - i,
  soy_yo: i === 6,
}));

async function abrir() {
  const comunidad = comunidadDePrueba();
  apiConError(403, {
    [`/comunidades/${COMUNIDAD}/publicaciones`]: {
      comunidad,
      datos: [PREGUNTA],
      total: 1,
      conteos: {},
    },
    '/comunidades/ranking': { datos: RANKING },
    '/comunidades': { datos: [comunidad] },
  });
  render(<PantallaComunidades />);
  return within(await screen.findByRole('article'));
}

describe('Comunidades compacta (T-107 #511)', () => {
  it('el formulario empieza cerrado, se abre al elegir un tipo y «Cancelar» lo cierra', async () => {
    await abrir();
    expect(screen.queryByRole('button', { name: 'Publicar' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /¿Qué quieres compartir/ }));
    const texto = screen.getByLabelText('Tu pregunta');
    await waitFor(() => {
      expect(document.activeElement).toBe(texto);
    });
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('button', { name: 'Publicar' })).toBeNull();
  });

  it('muestra la mejor respuesta y abre la conversación completa a pedido', async () => {
    const tarjeta = await abrir();
    tarjeta.getByText('Respuesta uno');
    expect(tarjeta.queryByText('Respuesta tres')).toBeNull();
    expect(tarjeta.queryByRole('textbox')).toBeNull();
    fireEvent.click(tarjeta.getByRole('button', { name: '3 respuestas' }));
    tarjeta.getByText('Respuesta tres');
    tarjeta.getByLabelText('Tu respuesta');
  });

  it('«Reportar» y «Eliminar» están en «Más opciones»', async () => {
    const tarjeta = await abrir();
    expect(tarjeta.queryByRole('button', { name: 'Eliminar' })).toBeNull();
    fireEvent.click(
      tarjeta.getByRole('button', { name: 'Más opciones de la publicación de Rosa Delgado' }),
    );
    tarjeta.getByRole('button', { name: 'Reportar' });
    fireEvent.click(tarjeta.getByRole('button', { name: 'Eliminar' }));
    tarjeta.getByText('¿Eliminar esta publicación?');
  });

  it('si la foto no carga, lo dice en lugar de dejar la imagen rota', async () => {
    const tarjeta = await abrir();
    fireEvent.error(tarjeta.getByRole('img', { name: 'Foto de Rosa Delgado' }));
    tarjeta.getByText('La foto no está disponible.');
    expect(tarjeta.queryByRole('img', { name: 'Foto de Rosa Delgado' })).toBeNull();
  });

  it('el ranking muestra los 3 primeros y mi puesto; «Ver los 8» muestra todos', async () => {
    await abrir();
    const lista = screen.getByRole('list', { name: 'Ranking de participación' });
    expect(within(lista).getAllByRole('listitem')).toHaveLength(4);
    within(lista).getByText(/Persona 7 \(tú\)/);
    // T-109 (#515): podio en los tres primeros; el orden para lectores de pantalla no cambia.
    const filas = within(lista).getAllByRole('listitem');
    expect(filas.map((f) => f.className.includes('podio'))).toEqual([true, true, true, false]);
    expect(filas[0]?.textContent).toMatch(/^1/);
    fireEvent.click(screen.getByRole('button', { name: 'Ver los 8' }));
    expect(within(lista).getAllByRole('listitem')).toHaveLength(8);
  });
});
