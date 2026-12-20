import { render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiConError } from '../../../pruebas/api-falsa';
import { COMUNIDAD, comunidadDePrueba } from '../../../pruebas/curso-falso';
import { PantallaComunidades } from './pantalla-comunidades';

vi.mock('../../../components/portal-con-sesion', () => import('../../../pruebas/api-falsa'));
vi.mock('../../../lib/sesion', async (original) => ({
  ...(await original<object>()),
  tokenVigente: () => Promise.resolve({ token: 'token-de-prueba', tokens: {} }),
}));

afterEach(() => {
  vi.unstubAllGlobals();
});

async function resumen(moderadores: string[]) {
  const comunidad = comunidadDePrueba({ moderadores, descripcion: 'Dudas del curso.' });
  apiConError(403, {
    [`/comunidades/${COMUNIDAD}/publicaciones`]: { comunidad, datos: [], total: 0, conteos: {} },
    '/comunidades/ranking': { datos: [] },
    '/comunidades': { datos: [comunidad] },
  });
  render(<PantallaComunidades />);
  return within(await screen.findByRole('complementary', { name: 'Resumen de la comunidad' }));
}

describe('Comunidades · «Moderan:» en el resumen (T-84 #439, P-178 #433)', () => {
  it('CP-COM-24: muestra la comunidad y los nombres de sus moderadores', async () => {
    const r = await resumen(['Juan Pérez', 'Norma Quispe']);
    r.getByRole('heading', { name: 'Trabajos en altura – Andina' });
    r.getByText('Dudas del curso.');
    r.getByText('136 miembros');
    r.getByText('Moderan: Juan Pérez, Norma Quispe');
  });

  it('CP-COM-24: sin moderadores nombrados no muestra «Moderan:»', async () => {
    const r = await resumen([]);
    r.getByText('136 miembros');
    expect(r.queryByText(/Moderan:/)).toBeNull();
  });
});
