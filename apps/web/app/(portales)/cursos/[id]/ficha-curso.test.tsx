import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CursoDetalle } from '../../../../lib/cursos';
import { apiConError } from '../../../../pruebas/api-falsa';
import { CURSO, cursoDePrueba } from '../../../../pruebas/curso-falso';
import { PantallaCurso } from './pantalla-curso';

vi.mock('../../../../components/portal-con-sesion', () => import('../../../../pruebas/api-falsa'));
vi.mock('../../../../lib/sesion', async (original) => ({
  ...(await original<object>()),
  tokenVigente: () => Promise.resolve({ token: 'token-de-prueba', tokens: {} }),
}));

afterEach(() => {
  vi.unstubAllGlobals();
});

const RESENAS = { datos: [], total: 0, page: 1, por_pagina: 10, promedio: null, distribucion: {} };
const VIDEO = 'https://archivos.prueba/presentacion.mp4?firma=1';

const conFicha = (): CursoDetalle => ({
  ...cursoDePrueba(),
  instructor: { nombre: 'Ing. Lucía Paredes', cargo: 'Instructora · Especialista SST' },
  aprendizajes: ['Inspeccionar el arnés antes de cada uso', 'Instalar una línea de vida'],
  habilidades: ['Trabajo en altura', 'Rescate'],
  video_presentacion: { url: VIDEO, duracion_seg: 90 },
});

function abrir(curso: CursoDetalle) {
  return apiConError(403, {
    [`/cursos/${CURSO}/resenas`]: RESENAS,
    [`/cursos/${CURSO}`]: curso,
  });
}

describe('Detalle del curso · Ficha del curso (T-80 #435, RN-CUR-11, CP-CUR-19)', () => {
  it('CP-CUR-19: muestra el instructor, «Lo que aprenderás» y las habilidades', async () => {
    abrir(conFicha());
    const { container } = render(<PantallaCurso id={CURSO} />);
    await screen.findByText('Ing. Lucía Paredes');
    expect(screen.getByText('Instructora · Especialista SST')).toBeTruthy();
    // Iniciales sin el título «Ing.», como en el prototipo.
    expect(container.querySelector('.fs-avatar')?.textContent).toBe('LP');

    expect(screen.getByRole('heading', { name: 'Lo que aprenderás' })).toBeTruthy();
    expect(screen.getByText('Inspeccionar el arnés antes de cada uso')).toBeTruthy();
    expect(screen.getByText('Instalar una línea de vida')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Habilidades que ganarás' })).toBeTruthy();
    const habilidades = screen.getByRole('list', { name: 'Habilidades que ganarás' });
    expect(
      within(habilidades)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['Trabajo en altura', 'Rescate']);
  });

  it('CP-CUR-19: el video de presentación se descarga solo al pulsar «Ver presentación» (§11, 3G)', async () => {
    abrir(conFicha());
    const { container } = render(<PantallaCurso id={CURSO} />);
    const boton = await screen.findByRole('button', { name: 'Ver presentación' });
    expect(screen.getByText('Video de presentación')).toBeTruthy();
    // Antes de pulsar no hay <video>: la pantalla no pide el archivo.
    expect(container.querySelector('video')).toBeNull();
    fireEvent.click(boton);
    const video = container.querySelector('video');
    expect(video?.getAttribute('src')).toBe(VIDEO);
    expect(video?.getAttribute('poster')).toBe('/portada.png');
    expect(video?.getAttribute('aria-label')).toBe('Video de presentación de Trabajos en altura');
  });

  it('CP-CUR-19: sin dato no muestra la ficha (tampoco con una copia descargada antes de T-80)', async () => {
    // cursoDePrueba() no trae los campos de la ficha, como una copia de HU-T13 anterior a T-80.
    abrir(cursoDePrueba());
    const { container } = render(<PantallaCurso id={CURSO} />);
    await screen.findByRole('heading', { name: 'Trabajos en altura' });
    await waitFor(() => {
      expect(screen.queryByRole('heading', { name: 'Programa del curso' })).toBeTruthy();
    });
    expect(screen.queryByRole('heading', { name: 'Lo que aprenderás' })).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Habilidades que ganarás' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Ver presentación' })).toBeNull();
    expect(screen.queryByText('Video de presentación')).toBeNull();
    expect(container.querySelector('.fs-avatar')).toBeNull();
  });

  it('CP-CUR-19: con habilidades y sin «Lo que aprenderás», la tarjeta se titula por las habilidades', async () => {
    abrir({
      ...cursoDePrueba(),
      instructor: null,
      aprendizajes: [],
      habilidades: ['Rescate'],
      video_presentacion: null,
    });
    render(<PantallaCurso id={CURSO} />);
    expect(await screen.findByRole('heading', { name: 'Habilidades que ganarás' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Lo que aprenderás' })).toBeNull();
    expect(screen.getByText('Rescate')).toBeTruthy();
  });
});
