import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiConError, MENSAJE_SIN_PERMISO } from '../../../pruebas/api-falsa';
import { PantallaCalificaciones } from './pantalla-calificaciones';

vi.mock('../../../components/portal-con-sesion', () => import('../../../pruebas/api-falsa'));

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Calificaciones · error en la primera carga (#343)', () => {
  it('con 403 muestra solo la alerta, sin «Cargando calificaciones…»', async () => {
    apiConError(403);
    render(<PantallaCalificaciones />);
    expect(await screen.findByText(MENSAJE_SIN_PERMISO)).toBeTruthy();
    expect(screen.queryByText('Cargando calificaciones…')).toBeNull();
    expect(document.querySelector('[aria-busy="true"]')).toBeNull();
  });
});
