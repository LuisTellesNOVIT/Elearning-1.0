import { render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiConError } from '../../../pruebas/api-falsa';
import type { RutaDeLista } from './api';
import { PantallaRutas } from './pantalla-rutas';

vi.mock(
  '../../../components/portal-con-sesion',
  async () => await import('../../../pruebas/api-falsa'),
);

afterEach(() => {
  vi.unstubAllGlobals();
});

const ruta = (nombre: string, avance_pct: number | null): RutaDeLista => ({
  id: nombre,
  empresa_id: '00000000-0000-4000-8000-000000000002',
  nombre,
  descripcion: null,
  estado: avance_pct === null ? 'borrador' : 'activa',
  cursos: [],
  duracion_min: 90,
  asignaciones: avance_pct === null ? 0 : 1,
  avance_pct,
  creado_en: '2026-12-01T15:00:00Z',
  actualizado_en: '2026-12-01T15:00:00Z',
});

const fila = (nombre: string): HTMLElement => {
  const tr = document.querySelector<HTMLElement>(`[data-ruta="${nombre}"]`);
  if (tr === null) throw new Error(`No está la ruta ${nombre}.`);
  return tr;
};

describe('Rutas · columna «Avance» (T-82 #437, P-178 #433)', () => {
  it('CP-RUT-14: muestra el promedio con su barra, 0 % si nadie avanzó y «—» sin trabajadores activos', async () => {
    const datos = [ruta('Inducción', 75), ruta('Altura', 0), ruta('Nueva', null)];
    apiConError(403, { '/rutas': { datos, total: 3 } });
    render(<PantallaRutas />);

    const barra = await screen.findByRole('progressbar', { name: 'Avance promedio de Inducción' });
    expect(barra.getAttribute('aria-valuenow')).toBe('75');
    expect(within(fila('Inducción')).getByText('75 %')).toBeTruthy();
    expect(within(fila('Altura')).getByText('0 %')).toBeTruthy();
    expect(screen.getAllByRole('columnheader').map((c) => c.textContent)).toEqual([
      'Ruta',
      'Contenido',
      'Avance',
      'Asignaciones',
      'Estado',
      'Acciones',
    ]);
    const nueva = within(fila('Nueva'));
    expect(nueva.getByText('—')).toBeTruthy();
    expect(nueva.getByText('Sin trabajadores activos asignados')).toBeTruthy();
    expect(nueva.queryByRole('progressbar')).toBeNull();
  });
});
