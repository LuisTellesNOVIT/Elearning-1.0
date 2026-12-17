import { render, screen, waitFor } from '@testing-library/react';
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

/** La API responde la lección, el curso, la comunidad y el avance guardado al abrir la lección. */
function abrir({
  avance,
  estado,
  comunidades = [comunidadDePrueba()],
  bloqueado = false,
}: {
  avance: number;
  estado: string;
  comunidades?: ReturnType<typeof comunidadDePrueba>[];
  bloqueado?: boolean;
}) {
  const curso = cursoDePrueba(avance, estado);
  return apiConError(403, {
    [`/lecciones/${LECCION}/reproducir`]: reproducir,
    [`/cursos/${CURSO}`]: { ...curso, bloqueo: { bloqueado, mensaje: null } },
    '/comunidades': { datos: comunidades },
    '/matriculas/mat/lecciones': {
      leccion_id: LECCION,
      estado: avance === 100 ? 'completada' : 'en_curso',
      posicion_seg: 0,
      pct_visto: 0,
      completada_en: null,
      enlace_abierto: false,
      matricula: { id: 'mat', estado, avance_pct: avance },
    },
  });
}

const RENDIR = 'Rendir evaluación →';

describe('Reproductor · «Rendir evaluación →» y «Preguntar en la comunidad» (T-74 #419)', () => {
  it('RN-PRO-05 · CP-COM-22: al 100 % aparece «Rendir evaluación →» y lleva a la evaluación final', async () => {
    abrir({ avance: 100, estado: 'completado' });
    render(<PantallaLeccion cursoId={CURSO} leccionId={LECCION} />);
    const enlace = await screen.findByRole('link', { name: RENDIR });
    expect(enlace.getAttribute('href')).toBe(`/cursos/${CURSO}/evaluacion`);
  });

  it('RN-PRO-05: sin el 100 % no se ofrece «Rendir evaluación →»', async () => {
    abrir({ avance: 80, estado: 'en_curso' });
    render(<PantallaLeccion cursoId={CURSO} leccionId={LECCION} />);
    await screen.findByText('Avance guardado');
    expect(screen.queryByRole('link', { name: RENDIR })).toBeNull();
  });

  it('RN-PRO-05: aprobado no vuelve a ver «Rendir evaluación →»', async () => {
    abrir({ avance: 100, estado: 'aprobado' });
    render(<PantallaLeccion cursoId={CURSO} leccionId={LECCION} />);
    await screen.findByText('Avance guardado');
    expect(screen.queryByRole('link', { name: RENDIR })).toBeNull();
  });

  it('RN-RUT-04: con el prerrequisito de su ruta sin aprobar no se ofrece la evaluación', async () => {
    abrir({ avance: 100, estado: 'completado', bloqueado: true });
    render(<PantallaLeccion cursoId={CURSO} leccionId={LECCION} />);
    await screen.findByText('Avance guardado');
    await waitFor(() => {
      expect(screen.getByRole('navigation', { name: 'Temario del curso' })).toBeTruthy();
    });
    expect(screen.queryByRole('link', { name: RENDIR })).toBeNull();
  });

  it('CP-COM-22: «Preguntar en la comunidad» abre Comunidades en la comunidad del curso', async () => {
    abrir({ avance: 40, estado: 'en_curso' });
    render(<PantallaLeccion cursoId={CURSO} leccionId={LECCION} />);
    const enlace = await screen.findByRole('link', { name: /Preguntar en la comunidad/ });
    expect(enlace.getAttribute('href')).toBe(`/comunidades?comunidad=${COMUNIDAD}`);
  });

  it('CP-COM-22: sin comunidad del curso no se muestra «Preguntar en la comunidad»', async () => {
    const espia = abrir({ avance: 40, estado: 'en_curso', comunidades: [] });
    render(<PantallaLeccion cursoId={CURSO} leccionId={LECCION} />);
    await screen.findByText('Avance guardado');
    await waitFor(() => {
      expect(espia.mock.calls.map(([url]) => String(url))).toContain('/v1/comunidades');
    });
    await screen.findByRole('heading', { name: 'Materiales de la lección' });
    expect(screen.queryByRole('link', { name: /Preguntar en la comunidad/ })).toBeNull();
  });
});
