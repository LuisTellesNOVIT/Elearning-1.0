import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiConError, MENSAJE_SIN_PERMISO } from '../../../pruebas/api-falsa';
import { PantallaCertificadosAdmin } from './pantalla-certificados';

vi.mock('../../../components/portal-con-sesion', () => import('../../../pruebas/api-falsa'));

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Certificados del admin · error en la primera carga (#343)', () => {
  it('con 403 muestra solo la alerta, sin «Cargando certificados…»', async () => {
    apiConError(403);
    render(<PantallaCertificadosAdmin />);
    expect(await screen.findByText(MENSAJE_SIN_PERMISO)).toBeTruthy();
    expect(screen.queryByText('Cargando certificados…')).toBeNull();
    expect(document.querySelector('[aria-busy="true"]')).toBeNull();
  });
});
