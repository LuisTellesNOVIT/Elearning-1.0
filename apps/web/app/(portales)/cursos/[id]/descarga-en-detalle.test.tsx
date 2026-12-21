import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CursoDetalle } from '../../../../lib/cursos';
import type * as ModuloDescargas from '../../../../lib/descargas';
import { descargarCurso, prepararDescarga } from '../../../../lib/descargas';
import { apiConError, supervisor } from '../../../../pruebas/api-falsa';
import { CURSO, cursoDePrueba } from '../../../../pruebas/curso-falso';
import { PantallaCurso } from './pantalla-curso';

// T-90 (#466; RN-PRO-07, P-118 #217, CP-PRO-22): «⬇ Descargar para ver offline» pasó de las
// tarjetas de Mis cursos al detalle del curso, junto a «Continuar curso», para quien tiene matrícula.

vi.mock('../../../../components/portal-con-sesion', () => import('../../../../pruebas/api-falsa'));
vi.mock('../../../../lib/sesion', async (original) => ({
  ...(await original<object>()),
  tokenVigente: () => Promise.resolve({ token: 'token-de-prueba', tokens: {} }),
}));
vi.mock('../../../../lib/descargas', async (original) => ({
  ...(await original<typeof ModuloDescargas>()),
  prepararDescarga: vi.fn(),
  descargarCurso: vi.fn(),
}));

const RESENAS = { datos: [], total: 0, page: 1, por_pagina: 10, promedio: null, distribucion: {} };

const leccion = (n: number, tipo: string, permite_offline: boolean) => ({
  id: `l${n}`,
  titulo: `Lección ${n}`,
  tipo,
  orden: n,
  duracion_min: 10,
  permite_offline,
  mi_progreso: null,
});

/** EPP de CP-PRO-22: 3 lecciones con permite_offline (video, PDF y texto), 1 SCORM y 1 enlace. */
function cursoEpp(cambios: Partial<CursoDetalle> = {}, estado = 'en_curso'): CursoDetalle {
  return {
    ...cursoDePrueba(40, estado),
    continuar_leccion_id: 'l1',
    modulos: [
      {
        id: 'mod',
        titulo: 'Módulo 1',
        orden: 1,
        lecciones: [
          leccion(1, 'video', true),
          leccion(2, 'pdf', true),
          leccion(3, 'texto', true),
          leccion(4, 'scorm', true),
          leccion(5, 'enlace', false),
        ],
      },
    ],
    ...cambios,
  };
}

function abrir(curso: CursoDetalle) {
  apiConError(403, {
    [`/cursos/${CURSO}/resenas`]: RESENAS,
    [`/cursos/${CURSO}`]: curso,
    '/comunidades': { datos: [] },
  });
  render(<PantallaCurso id={CURSO} />);
}

const botonDescarga = () =>
  screen.queryByRole('button', { name: 'Descargar Trabajos en altura para ver offline' });

beforeEach(() => {
  localStorage.clear();
  vi.mocked(prepararDescarga).mockReset();
  vi.mocked(descargarCurso).mockReset();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Detalle del curso · «⬇ Descargar para ver offline» (T-90 #466, RN-PRO-07)', () => {
  it('CP-PRO-22: con matrícula y lecciones descargables, el botón está junto a «Continuar curso»', async () => {
    abrir(cursoEpp());
    await screen.findByRole('link', { name: 'Continuar curso' });
    const boton = botonDescarga();
    expect(boton?.textContent).toBe('⬇ Descargar para ver offline');
  });

  it('CP-PRO-22: muestra el tamaño antes de confirmar y descarga solo al confirmar', async () => {
    const preparada = {
      detalle: cursoEpp(),
      matricula_id: 'mat',
      lecciones: [],
      total: 5,
      bytes: 3 * 1024 * 1024,
      preparada_en: Date.now(),
    } as unknown as ModuloDescargas.DescargaPreparada;
    // Simula 3 lecciones preparadas sin depender de su forma.
    Object.assign(preparada, { lecciones: [{}, {}, {}] });
    vi.mocked(prepararDescarga).mockResolvedValue(preparada);
    vi.mocked(descargarCurso).mockResolvedValue(undefined as never);
    abrir(cursoEpp());
    await screen.findByRole('link', { name: 'Continuar curso' });
    const boton = botonDescarga();
    if (!boton) throw new Error('Falta el botón de descarga.');
    fireEvent.click(boton);
    expect(
      await screen.findByText('Se guardarán en tu celular 3 de 5 lecciones (3.0 MB).', {
        exact: false,
      }),
    ).toBeTruthy();
    expect(descargarCurso).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /^Descargar 3/ }));
    await waitFor(() => {
      expect(descargarCurso).toHaveBeenCalledTimes(1);
    });
  });

  it('CP-PRO-22: con el curso descargado dice «3 de 5 lecciones disponibles sin conexión»', async () => {
    localStorage.setItem(
      'novit-descargas',
      JSON.stringify({
        usuario_id: supervisor.id,
        cursos: {
          [CURSO]: {
            curso_id: CURSO,
            matricula_id: 'mat',
            titulo: 'Trabajos en altura',
            portada_url: '/portada.png',
            categoria: 'Seguridad',
            obligatorio: true,
            descargada_en: new Date().toISOString(),
            bytes: 2048,
            lecciones_total: 5,
            lecciones: ['l1', 'l2', 'l3'],
          },
        },
      }),
    );
    abrir(cursoEpp());
    expect(await screen.findByText('✓ Disponible sin conexión', { exact: false })).toBeTruthy();
    expect(
      screen.getByText('3 de 5 lecciones disponibles sin conexión', { exact: false }),
    ).toBeTruthy();
    expect(
      screen.getByRole('button', { name: 'Quitar la descarga de Trabajos en altura' }),
    ).toBeTruthy();
    expect(botonDescarga()).toBeNull();
  });

  it('RN-PRO-07: sin lecciones descargables no hay botón', async () => {
    abrir(
      cursoEpp({
        modulos: [
          {
            id: 'mod',
            titulo: 'Módulo 1',
            orden: 1,
            lecciones: [leccion(1, 'scorm', true), leccion(2, 'video', false)],
          },
        ],
      }),
    );
    await screen.findByRole('link', { name: 'Continuar curso' });
    expect(botonDescarga()).toBeNull();
  });

  it('RN-PRO-07: con la matrícula vencida no hay botón', async () => {
    abrir(cursoEpp({}, 'vencido'));
    await screen.findByRole('heading', { name: 'Trabajos en altura' });
    await screen.findByRole('link', { name: 'Ver evaluación' });
    expect(botonDescarga()).toBeNull();
  });

  it('RN-PRO-07: sin matrícula del curso no hay botón', async () => {
    abrir(cursoEpp({ mi_matricula: null, puede_inscribirse: true }));
    await screen.findByRole('button', { name: 'Inscribirme' });
    expect(botonDescarga()).toBeNull();
  });
});
