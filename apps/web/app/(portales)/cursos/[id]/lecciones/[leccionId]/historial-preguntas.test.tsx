import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiConError } from '../../../../../../pruebas/api-falsa';
import {
  COMUNIDAD,
  comunidadDePrueba,
  CURSO,
  cursoDePrueba,
} from '../../../../../../pruebas/curso-falso';
import type { Reproducir } from '../../../../../../lib/reproductor';
import { PantallaLeccion } from './pantalla-leccion';

vi.mock(
  '../../../../../../components/portal-con-sesion',
  () => import('../../../../../../pruebas/api-falsa'),
);
vi.mock('../../../../../../lib/sesion', async (original) => ({
  ...(await original<object>()),
  tokenVigente: () => Promise.resolve({ token: 'token-de-prueba', tokens: {} }),
}));

afterEach(() => {
  vi.unstubAllGlobals();
});

const LECCION = '00000000-0000-4000-8000-0000000000e1';

const reproducir: Reproducir = {
  leccion: {
    id: LECCION,
    titulo: 'Rescate en altura',
    tipo: 'enlace',
    duracion_min: 5,
    contenido_texto: null,
    url: 'https://www.gob.pe/sunafil',
    permite_offline: false,
  },
  curso: { id: CURSO, titulo: 'Trabajos en altura' },
  matricula_id: 'mat',
  progreso: null,
  video: null,
  archivo: null,
  scorm: null,
  materiales: [],
  anterior_id: null,
  siguiente_id: null,
  vence_en: '2026-12-17T20:00:00.000Z',
};

const TEMA = '00000000-0000-4000-8000-0000000000d2';

const pregunta = (id: string, texto: string, creado_en: string, cambios: object = {}) => ({
  id,
  tipo: 'pregunta',
  texto,
  creado_en,
  estado: 'publicada',
  total_comentarios: 0,
  ...cambios,
});

/** La lección y dos comunidades: la del curso y una de tema, cada una con sus preguntas. */
function abrir({
  delCurso = [],
  deTema = [],
  totalTema,
}: {
  delCurso?: object[];
  deTema?: object[];
  totalTema?: number;
} = {}) {
  const curso = comunidadDePrueba();
  const tema = comunidadDePrueba({ id: TEMA, nombre: 'Seguridad', tipo: 'tema', curso: null });
  return apiConError(500, {
    [`/lecciones/${LECCION}/reproducir`]: reproducir,
    [`/lecciones/${LECCION}/notas`]: { datos: [] },
    [`/cursos/${CURSO}`]: cursoDePrueba(40, 'en_curso'),
    [`/comunidades/${COMUNIDAD}/publicaciones`]: {
      comunidad: curso,
      datos: delCurso,
      total: delCurso.length,
    },
    [`/comunidades/${TEMA}/publicaciones`]: {
      comunidad: tema,
      datos: deTema,
      total: totalTema ?? deTema.length,
    },
    '/comunidades': { datos: [curso, tema] },
  });
}

const pedidas = (espia: ReturnType<typeof abrir>) =>
  espia.mock.calls.map(([url]) => String(url)).filter((u) => u.includes('/publicaciones'));

describe('Reproductor · «📋 Historial» de mis preguntas (T-84 #439, P-178 #433)', () => {
  it('CP-COM-23 · §11: el historial se pide al abrir la pestaña, no al cargar la lección', async () => {
    const espia = abrir();
    render(<PantallaLeccion cursoId={CURSO} leccionId={LECCION} />);
    const pestana = await screen.findByRole('tab', { name: '📋 Historial' });
    expect(screen.getByRole('tab', { name: '📝 Mis notas' }).getAttribute('aria-selected')).toBe(
      'true',
    );
    await screen.findByRole('link', { name: /Preguntar en la comunidad/ });
    expect(pedidas(espia)).toEqual([]);

    fireEvent.click(pestana);
    await screen.findByText('Aún no tienes preguntas sobre este curso.');
    const urls = pedidas(espia);
    expect(urls).toHaveLength(2);
    for (const u of urls) {
      const q = new URL(u, 'http://localhost').searchParams;
      expect([q.get('tipo'), q.get('autor'), q.get('curso_id')]).toEqual(['pregunta', 'yo', CURSO]);
    }
  });

  it('CP-COM-23: junta mis comunidades, la más reciente primero, con respuestas y enlace', async () => {
    abrir({
      delCurso: [
        pregunta('p1', '¿Cada cuánto se cambia el arnés?', '2026-12-10T15:00:00.000Z', {
          total_comentarios: 1,
        }),
        pregunta('p0', '', '2026-12-01T15:00:00.000Z', { estado: 'oculta' }),
      ],
      deTema: [
        pregunta('p2', '¿Qué lentes uso?', '2026-12-12T15:00:00.000Z', { total_comentarios: 4 }),
      ],
    });
    render(<PantallaLeccion cursoId={CURSO} leccionId={LECCION} />);
    fireEvent.click(await screen.findByRole('tab', { name: '📋 Historial' }));
    const lista = await screen.findByRole('list', { name: 'Mis preguntas de este curso' });
    const filas = [...lista.querySelectorAll('li')].map((li) => li.textContent);
    expect(filas).toHaveLength(3);
    expect(filas[0]).toMatch(/Seguridad¿Qué lentes uso\?.* · 4 respuestas$/);
    expect(filas[1]).toMatch(/¿Cada cuánto se cambia el arnés\?.* · 1 respuesta$/);
    expect(filas[2]).toContain('Oculto por moderación');
    expect(screen.getByRole('link', { name: '¿Qué lentes uso?' }).getAttribute('href')).toBe(
      `/comunidades?comunidad=${TEMA}&publicacion=p2`,
    );
  });

  it('CP-COM-23: avisa cuando hay más preguntas de las que muestra', async () => {
    abrir({
      deTema: Array.from({ length: 50 }, (_, i) =>
        pregunta(`t${String(i)}`, `Pregunta ${String(i)}`, '2026-12-12T15:00:00.000Z'),
      ),
      totalTema: 63,
    });
    render(<PantallaLeccion cursoId={CURSO} leccionId={LECCION} />);
    fireEvent.click(await screen.findByRole('tab', { name: '📋 Historial' }));
    await screen.findByText('Estas son tus 50 preguntas más recientes de 63.');
  });

  it('CP-COM-23: si una comunidad falla, muestra el error y no un historial incompleto', async () => {
    const espia = abrir({
      delCurso: [pregunta('p1', '¿Cada cuánto se cambia el arnés?', '2026-12-10T15:00:00.000Z')],
    });
    const responder = espia.getMockImplementation() as (url: unknown) => Promise<Response>;
    const mensaje = 'Ocurrió un error. Inténtalo de nuevo.';
    vi.stubGlobal('fetch', (url: unknown) =>
      String(url).includes(`/comunidades/${TEMA}/publicaciones`)
        ? Promise.resolve(
            new Response(JSON.stringify({ error: { codigo: 'ERROR_INTERNO', mensaje } }), {
              status: 500,
            }),
          )
        : responder(url),
    );
    render(<PantallaLeccion cursoId={CURSO} leccionId={LECCION} />);
    fireEvent.click(await screen.findByRole('tab', { name: '📋 Historial' }));
    expect((await screen.findByRole('alert')).textContent).toBe(mensaje);
    expect(screen.queryByText('¿Cada cuánto se cambia el arnés?')).toBeNull();
  });

  it('CP-COM-23: cambiar de pestaña no borra la nota a medio escribir', async () => {
    abrir();
    render(<PantallaLeccion cursoId={CURSO} leccionId={LECCION} />);
    const nota = await screen.findByLabelText('Nota general de la lección');
    fireEvent.change(nota, { target: { value: 'Revisar el casco' } });
    fireEvent.click(screen.getByRole('tab', { name: '📋 Historial' }));
    await screen.findByText('Aún no tienes preguntas sobre este curso.');
    fireEvent.click(screen.getByRole('tab', { name: '📝 Mis notas' }));
    expect(screen.getByLabelText<HTMLTextAreaElement>('Nota general de la lección').value).toBe(
      'Revisar el casco',
    );
  });
});
