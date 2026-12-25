import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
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

async function abrir(estado: string) {
  apiConError(404, {
    [`/cursos/${CURSO}/resenas`]: {
      datos: [],
      total: 0,
      page: 1,
      por_pagina: 10,
      promedio: null,
      distribucion: {},
    },
    [`/cursos/${CURSO}`]: {
      ...cursoDePrueba(100, estado),
      descripcion: '[MUESTRA] Arnés y líneas de vida.',
      modulos: [
        {
          id: 'm1',
          titulo: 'Parte 1',
          lecciones: [
            {
              id: 'l1',
              titulo: 'El arnés',
              tipo: 'video',
              duracion_min: 2,
              mi_progreso: 'completada',
            },
          ],
        },
      ],
    },
    '/comunidades': { datos: [] },
  });
  render(<PantallaCurso id={CURSO} />);
  return (await screen.findByText('Evaluación final')).closest('li') as HTMLElement;
}

describe('Detalle del curso · paso de la evaluación final (T-149, HU-T04)', () => {
  it('con el curso aprobado, el último paso se ve terminado y «Aprobada»', async () => {
    const paso = await abrir('aprobado');
    expect(paso.textContent).toContain('Aprobada');
    expect(paso.textContent).not.toContain('Se habilita al completar');
    expect(paso.querySelector('[data-hecho]')).toBeTruthy();
  });

  it('con las lecciones completas y sin aprobar, el paso sigue pendiente', async () => {
    const paso = await abrir('completado');
    expect(paso.textContent).toContain('Se habilita al completar las lecciones');
    expect(paso.textContent).not.toContain('Aprobada');
    expect(paso.querySelector('[data-hecho]')).toBeNull();
  });

  it('no muestra la marca interna «[MUESTRA]», pero avisa que es contenido de muestra', async () => {
    await abrir('aprobado');
    expect(screen.getByText('Arnés y líneas de vida.')).toBeTruthy();
    expect(screen.queryByText(/\[MUESTRA\]/)).toBeNull();
    expect(screen.getByText('Este curso tiene contenido de muestra.')).toBeTruthy();
  });
});
