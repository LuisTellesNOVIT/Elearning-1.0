import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Curso, VersionCurso } from '../api';
import { FichaCurso } from './ficha-editor';
import { fechaHoraLima, HistorialVersiones } from './historial-versiones';

vi.mock('../../../../lib/sesion', async (original) => ({
  ...(await original<object>()),
  tokenVigente: () => Promise.resolve({ token: 'token-de-prueba', tokens: {} }),
}));

// T-80 (#435; P-178 #433, puntos 2 y 12): «Ficha del curso» (RN-CUR-11, CP-CUR-19) e «Historial de
// versiones» (CP-CUR-20) del editor del admin.

const CURSO: Curso = {
  id: '00000000-0000-4000-8000-0000000000c1',
  empresa_id: '00000000-0000-4000-8000-0000000000e1',
  codigo: 'RCP',
  titulo: 'Primeros auxilios y RCP',
  categoria: { id: '00000000-0000-4000-8000-0000000000a1', nombre: 'Emergencias' },
  estado: 'publicado',
  version: 2,
  nivel: 'intermedio',
  obligatorio: false,
  alto_riesgo: false,
  duracion_min: 120,
  portada: null,
  matriculas_activas: 3,
  editable: true,
  publicado_en: '2026-12-02T15:00:00.000Z',
  descripcion: 'Atención inicial de lesionados en el trabajo.',
  portada_url: '',
  instructor_nombre: null,
  instructor_cargo: null,
  aprendizajes: [],
  habilidades: [],
  video_presentacion: null,
  banco_id: null,
  preguntas_en_banco: 0,
  cantidad_sorteo: null,
  modulos: [],
  faltantes: [],
};

const json = (estado: number, cuerpo: unknown) =>
  new Response(JSON.stringify(cuerpo), {
    status: estado,
    headers: { 'content-type': 'application/json' },
  });

beforeAll(() => {
  // jsdom no abre <dialog> como modal.
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    this.open = false;
  };
});

afterEach(() => {
  vi.unstubAllGlobals();
});

/** fetch falso: responde `respuesta` y guarda cada pedido (método, ruta y cuerpo). */
function api(respuesta: (cuerpo: Record<string, unknown>) => Response) {
  const pedidos: { metodo: string; ruta: string; cuerpo: Record<string, unknown> }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((entrada: RequestInfo | URL, opciones: RequestInit = {}) => {
      const cuerpo = JSON.parse(typeof opciones.body === 'string' ? opciones.body : '{}') as Record<
        string,
        unknown
      >;
      pedidos.push({
        metodo: opciones.method ?? 'GET',
        ruta:
          typeof entrada === 'string'
            ? entrada
            : entrada instanceof URL
              ? entrada.href
              : entrada.url,
        cuerpo,
      });
      return Promise.resolve(respuesta(cuerpo));
    }),
  );
  return pedidos;
}

describe('Editor de cursos · Ficha del curso (T-80 #435, RN-CUR-11, CP-CUR-19)', () => {
  it('CP-CUR-19: guarda instructor, un punto por línea y habilidades separadas por comas', async () => {
    const pedidos = api((c) =>
      json(200, {
        ...CURSO,
        instructor_nombre: c.instructor_nombre,
        instructor_cargo: c.instructor_cargo,
        aprendizajes: c.aprendizajes,
        habilidades: c.habilidades,
      }),
    );
    const alGuardar = vi.fn();
    render(<FichaCurso curso={CURSO} editable alGuardar={alGuardar} />);
    expect(
      screen.getByText(
        'Opcional. Lo que dejes vacío no se muestra al trabajador en el detalle del curso.',
      ),
    ).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Instructor'), {
      target: { value: 'Ing. Lucía Paredes' },
    });
    fireEvent.change(screen.getByLabelText('Cargo o especialidad del instructor'), {
      target: { value: 'Instructora · Especialista SST' },
    });
    fireEvent.change(screen.getByLabelText('Lo que aprenderás'), {
      target: { value: 'Evaluar la escena\n\n  Aplicar RCP de alta calidad  \n' },
    });
    fireEvent.change(screen.getByLabelText('Habilidades que ganarás'), {
      target: { value: 'Primeros auxilios, Uso del DEA, ' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar ficha' }));
    await waitFor(() => {
      expect(alGuardar).toHaveBeenCalledOnce();
    });
    expect(pedidos[0]).toEqual({
      metodo: 'PATCH',
      ruta: `/v1/cursos/${CURSO.id}`,
      cuerpo: {
        instructor_nombre: 'Ing. Lucía Paredes',
        instructor_cargo: 'Instructora · Especialista SST',
        aprendizajes: ['Evaluar la escena', 'Aplicar RCP de alta calidad'],
        habilidades: ['Primeros auxilios', 'Uso del DEA'],
      },
    });
    expect(alGuardar.mock.calls[0]?.[1]).toBe('Guardamos la ficha del curso.');
  });

  it('RN-CUR-11: el 422 muestra el mensaje bajo su campo', async () => {
    api(() =>
      json(422, {
        error: {
          codigo: 'VALIDACION',
          mensaje: 'Hay campos inválidos.',
          fields: [
            {
              campo: 'aprendizajes',
              codigo: 'RN-CUR-11',
              mensaje: 'Escribe hasta 8 puntos en «Lo que aprenderás».',
            },
          ],
        },
      }),
    );
    render(<FichaCurso curso={CURSO} editable alGuardar={() => undefined} />);
    fireEvent.click(screen.getByRole('button', { name: 'Guardar ficha' }));
    expect((await screen.findByRole('alert')).textContent).toBe(
      'Escribe hasta 8 puntos en «Lo que aprenderás».',
    );
  });

  it('CP-CUR-19: el video de presentación se puede quitar', async () => {
    const pedidos = api(() => json(200, { ...CURSO, video_presentacion: null }));
    const alGuardar = vi.fn();
    render(
      <FichaCurso
        curso={{
          ...CURSO,
          video_presentacion: { id: 'v1', nombre: 'presentacion.mp4', url: '/firmada.mp4' },
        }}
        editable
        alGuardar={alGuardar}
      />,
    );
    const video = document.querySelector('video');
    expect(video?.getAttribute('preload')).toBe('none');
    expect(screen.getByText('presentacion.mp4')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Quitar video' }));
    await waitFor(() => {
      expect(alGuardar).toHaveBeenCalledOnce();
    });
    expect(pedidos[0]?.cuerpo).toEqual({ video_presentacion_recurso_id: null });
    expect(alGuardar.mock.calls[0]?.[1]).toBe('Quitamos el video de presentación.');
  });

  it('RN-SEG-08: un curso del catálogo general se ve sin poder editar la ficha', () => {
    api(() => json(500, {}));
    render(
      <FichaCurso
        curso={{ ...CURSO, empresa_id: null, editable: false, instructor_nombre: 'Rosa Delgado' }}
        editable={false}
        alGuardar={() => undefined}
      />,
    );
    expect(screen.getByLabelText<HTMLInputElement>('Instructor').disabled).toBe(true);
    expect(screen.getByLabelText<HTMLInputElement>('Instructor').value).toBe('Rosa Delgado');
    expect(screen.queryByRole('button', { name: 'Guardar ficha' })).toBeNull();
    expect(document.querySelector('input[type="file"]')).toBeNull();
    expect(screen.getByText('Sin video de presentación.')).toBeTruthy();
  });
});

describe('Editor de cursos · Historial de versiones (T-80 #435, P-178 #433, CP-CUR-20)', () => {
  const VERSIONES: VersionCurso[] = [
    { version: 2, fecha: '2026-12-09T15:30:00.000Z', actual: true },
    { version: 1, fecha: null, actual: false },
  ];

  it('CP-CUR-20: lista cada versión con su fecha en hora de Lima, sin acciones', async () => {
    const pedidos = api(() => json(200, { datos: VERSIONES }));
    render(<HistorialVersiones cursoId={CURSO.id} />);
    expect(pedidos).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: 'Historial de versiones' }));
    const dialogo = await screen.findByRole('dialog', { name: 'Historial de versiones' });
    const lista = await within(dialogo).findByRole('list', { name: 'Versiones del curso' });
    expect(
      within(lista)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual([
      `Versión 2 · actual${fechaHoraLima(VERSIONES[0]?.fecha ?? '')}`,
      'Versión 1Sin fecha registrada',
    ]);
    expect(fechaHoraLima('2026-12-09T15:30:00.000Z')).toBe('09/12/2026, 10:30');
    expect(pedidos[0]?.ruta).toBe(`/v1/gestion/cursos/${CURSO.id}/versiones`);
    // Solo lectura: no ofrece volver a una versión anterior.
    expect(
      within(dialogo)
        .getAllByRole('button')
        .map((b) => b.getAttribute('aria-label')),
    ).toEqual(['Cerrar']);
  });

  it('CP-CUR-20: si el historial no carga, lo dice sin quedar en «Cargando…»', async () => {
    api(() =>
      json(404, { error: { codigo: 'NO_ENCONTRADO', mensaje: 'No encontramos el curso.' } }),
    );
    render(<HistorialVersiones cursoId={CURSO.id} />);
    fireEvent.click(screen.getByRole('button', { name: 'Historial de versiones' }));
    expect((await screen.findByRole('alert')).textContent).toBe('No encontramos el curso.');
    expect(screen.queryByText('Cargando el historial…')).toBeNull();
  });
});
