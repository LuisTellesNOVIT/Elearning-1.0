import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cursosUnicos } from '../../../lib/comunidades';
import { apiConError } from '../../../pruebas/api-falsa';
import { COMUNIDAD, comunidadDePrueba, CURSO, OTRO_CURSO } from '../../../pruebas/curso-falso';
import { PantallaComunidades } from './pantalla-comunidades';

/**
 * T-75 (#420): «📘 Curso relacionado» en el compositor de Comunidades, con los cursos del trabajador
 * (GET /me/matriculas), y apertura de la comunidad indicada en `?comunidad=` (enlace de T-74).
 * Prototipo `is.comunidades`.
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

const SEDE = '00000000-0000-4000-8000-0000000000d2';

const FEED_VACIO = {
  datos: [],
  total: 0,
  page: 1,
  por_pagina: 50,
  conteos: {
    todo: 0,
    pregunta: 0,
    anuncio: 0,
    encuesta: 0,
    evento: 0,
    practica: 0,
    sin_responder: 0,
  },
};

const matricula = (id: string, titulo: string) => ({
  id: `m-${id}-${titulo}`,
  curso: { id, titulo },
});

function abrir(matriculas: unknown[] | null) {
  const sede = comunidadDePrueba({
    id: SEDE,
    nombre: 'Planta Lima',
    tipo: 'sede',
    curso: null,
    tipos_permitidos: ['pregunta', 'practica', 'encuesta'],
  });
  const curso = comunidadDePrueba({ tipos_permitidos: ['pregunta', 'practica', 'encuesta'] });
  return apiConError(403, {
    [`/comunidades/${SEDE}/publicaciones`]: { ...FEED_VACIO, comunidad: sede },
    [`/comunidades/${COMUNIDAD}/publicaciones`]: { ...FEED_VACIO, comunidad: curso },
    '/comunidades/ranking': { datos: [] },
    '/comunidades': { datos: [sede, curso] },
    ...(matriculas === null ? {} : { '/me/matriculas': { datos: matriculas, total: 0 } }),
  });
}

/** El formulario se abre al elegir un tipo (T-107 #511). */
async function abrirFormulario() {
  fireEvent.click(await screen.findByRole('button', { name: 'Pregunta' }));
}

type Espia = ReturnType<typeof apiConError>;

function cuerpoPublicado(espia: Espia): Record<string, unknown> | undefined {
  const llamada = espia.mock.calls.find(
    ([u, init]) =>
      String(u).includes('/publicaciones') && (init as RequestInit | undefined)?.method === 'POST',
  );
  const init = llamada?.[1] as RequestInit | undefined;
  return typeof init?.body === 'string'
    ? (JSON.parse(init.body) as Record<string, unknown>)
    : undefined;
}

describe('Comunidades · Curso relacionado y apertura por enlace (T-75 #420)', () => {
  it('ofrece «Sin curso relacionado» y los cursos del trabajador, una vez cada uno y por título', async () => {
    abrir([
      matricula(OTRO_CURSO, 'Trabajos en altura'),
      matricula(CURSO, 'Espacios confinados'),
      matricula(CURSO, 'Espacios confinados'),
    ]);
    render(<PantallaComunidades />);
    await abrirFormulario();
    const selector = await screen.findByRole('combobox', { name: 'Curso relacionado' });
    await waitFor(() => {
      expect(within(selector).getAllByRole('option')).toHaveLength(3);
    });
    expect(
      within(selector)
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual(['Sin curso relacionado', 'Espacios confinados', 'Trabajos en altura']);
    expect((selector as HTMLSelectElement).value).toBe('');
  });

  it('envía curso_id con el curso elegido y el selector vuelve a «Sin curso relacionado»', async () => {
    const espia = abrir([matricula(CURSO, 'Trabajos en altura')]);
    render(<PantallaComunidades />);
    await abrirFormulario();
    const selector = await screen.findByRole('combobox', { name: 'Curso relacionado' });
    await screen.findByRole('option', { name: 'Trabajos en altura' });
    fireEvent.change(selector, { target: { value: CURSO } });
    fireEvent.change(screen.getByLabelText('Tu pregunta'), {
      target: { value: '¿Cada cuánto se revisa el arnés?' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Publicar' }));
    await screen.findByText('Tu publicación ya está en la comunidad.');
    expect(cuerpoPublicado(espia)).toEqual({
      tipo: 'pregunta',
      texto: '¿Cada cuánto se revisa el arnés?',
      curso_id: CURSO,
    });
    // Al publicar se cierra; al abrirlo de nuevo empieza vacío.
    expect(screen.queryByRole('combobox', { name: 'Curso relacionado' })).toBeNull();
    await abrirFormulario();
    expect(
      screen.getByRole<HTMLSelectElement>('combobox', { name: 'Curso relacionado' }).value,
    ).toBe('');
  });

  it('sin curso elegido no envía curso_id', async () => {
    const espia = abrir([matricula(CURSO, 'Trabajos en altura')]);
    render(<PantallaComunidades />);
    await abrirFormulario();
    await screen.findByRole('option', { name: 'Trabajos en altura' });
    fireEvent.change(screen.getByLabelText('Tu pregunta'), {
      target: { value: 'Comparto el check list de EPP.' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Publicar' }));
    await screen.findByText('Tu publicación ya está en la comunidad.');
    expect(cuerpoPublicado(espia)).not.toHaveProperty('curso_id');
  });

  it('sin el rol trabajador (403 en /me/matriculas) el selector queda solo con «Sin curso relacionado»', async () => {
    abrir(null);
    render(<PantallaComunidades />);
    await abrirFormulario();
    const selector = await screen.findByRole('combobox', { name: 'Curso relacionado' });
    await waitFor(() => {
      expect(within(selector).getAllByRole('option')).toHaveLength(1);
    });
  });

  it('abre la comunidad indicada en ?comunidad= (enlace de T-74)', async () => {
    window.history.replaceState(null, '', `/comunidades?comunidad=${COMUNIDAD}`);
    abrir([]);
    render(<PantallaComunidades />);
    const nav = await screen.findByRole('navigation', { name: 'Tus comunidades' });
    await waitFor(() => {
      expect(within(nav).getByRole('button', { pressed: true }).textContent).toContain(
        'Trabajos en altura – Andina',
      );
    });
    expect(
      await screen.findByRole('heading', { name: 'Publicar en Trabajos en altura – Andina como' }),
    ).toBeTruthy();
  });
});

describe('cursosUnicos (T-75 #420)', () => {
  it('quita los repetidos y ordena por título en español', () => {
    expect(
      cursosUnicos([
        { id: 'b', titulo: 'Ética' },
        { id: 'a', titulo: 'Altura' },
        { id: 'b', titulo: 'Ética' },
      ]),
    ).toEqual([
      { id: 'a', titulo: 'Altura' },
      { id: 'b', titulo: 'Ética' },
    ]);
  });
});
