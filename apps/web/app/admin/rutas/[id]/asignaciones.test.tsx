import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiConError, MENSAJE_SIN_PERMISO } from '../../../../pruebas/api-falsa';
import type { Ruta } from '../api';
import { Asignaciones } from './asignaciones';

afterEach(() => {
  vi.unstubAllGlobals();
});

const ruta: Ruta = {
  id: '00000000-0000-4000-8000-0000000000a1',
  empresa_id: '00000000-0000-4000-8000-000000000002',
  nombre: 'Inducción de obra',
  descripcion: null,
  estado: 'borrador',
  cursos: [],
  duracion_min: 0,
  asignaciones: 0,
  creado_en: '2026-12-01T15:00:00Z',
  actualizado_en: '2026-12-01T15:00:00Z',
};

describe('Asignaciones de la ruta · error en la primera carga (#343)', () => {
  it('con 403 muestra solo la alerta, sin «Cargando asignaciones…»', async () => {
    apiConError(403);
    render(<Asignaciones ruta={ruta} />);
    expect(await screen.findByText(MENSAJE_SIN_PERMISO)).toBeTruthy();
    expect(screen.queryByText('Cargando asignaciones…')).toBeNull();
    expect(document.querySelector('[aria-busy="true"]')).toBeNull();
  });
});
