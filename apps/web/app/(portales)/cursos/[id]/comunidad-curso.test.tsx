import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiConError } from '../../../../pruebas/api-falsa';
import type { Comunidad } from '../../../../lib/comunidades';
import {
  COMUNIDAD,
  comunidadDePrueba,
  CURSO,
  cursoDePrueba,
  OTRO_CURSO,
} from '../../../../pruebas/curso-falso';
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

function abrir(comunidades: Comunidad[]) {
  return apiConError(403, {
    [`/cursos/${CURSO}/resenas`]: RESENAS,
    [`/cursos/${CURSO}`]: cursoDePrueba(),
    '/comunidades': { datos: comunidades },
  });
}

describe('Detalle del curso · Comunidad del curso (T-74 #419, CP-COM-22)', () => {
  it('CP-COM-22: con una comunidad de tipo curso muestra la tarjeta e «Ir a la comunidad» la abre', async () => {
    const espia = abrir([
      comunidadDePrueba({ id: 'sede', tipo: 'sede', curso: null, nombre: 'Planta Lima' }),
      comunidadDePrueba(),
    ]);
    render(<PantallaCurso id={CURSO} />);
    const enlace = await screen.findByRole('link', { name: 'Ir a la comunidad' });
    expect(enlace.getAttribute('href')).toBe(`/comunidades?comunidad=${COMUNIDAD}`);
    expect(screen.getByRole('heading', { name: 'Comunidad del curso' })).toBeTruthy();
    expect(screen.getByText('Trabajos en altura – Andina')).toBeTruthy();
    expect(screen.getByText('136 miembros · 3 preguntas sin responder')).toBeTruthy();
    expect(espia.mock.calls.map(([url]) => String(url))).toContain('/v1/comunidades');
  });

  it('CP-COM-22: sin comunidad de ese curso (otro curso, de sede o archivada) no hay tarjeta', async () => {
    abrir([
      comunidadDePrueba({ curso: { id: OTRO_CURSO, titulo: 'Espacios confinados' } }),
      comunidadDePrueba({ id: 'sede', tipo: 'sede', curso: null }),
      comunidadDePrueba({ id: 'archivada', estado: 'archivada' }),
    ]);
    render(<PantallaCurso id={CURSO} />);
    await screen.findByRole('heading', { name: 'Trabajos en altura' });
    await waitFor(() => {
      expect(screen.queryByRole('heading', { name: 'Programa del curso' })).toBeTruthy();
    });
    expect(screen.queryByRole('heading', { name: 'Comunidad del curso' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Ir a la comunidad' })).toBeNull();
  });

  it('CP-COM-22: si GET /comunidades falla, el detalle del curso se ve igual, sin la tarjeta', async () => {
    apiConError(500, {
      [`/cursos/${CURSO}/resenas`]: RESENAS,
      [`/cursos/${CURSO}`]: cursoDePrueba(),
    });
    render(<PantallaCurso id={CURSO} />);
    await screen.findByRole('heading', { name: 'Trabajos en altura' });
    expect(screen.queryByRole('heading', { name: 'Comunidad del curso' })).toBeNull();
  });
});
