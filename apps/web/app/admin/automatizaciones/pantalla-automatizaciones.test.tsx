import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiConError, MENSAJE_SIN_PERMISO } from '../../../pruebas/api-falsa';
import { PantallaAutomatizaciones } from './pantalla-automatizaciones';

vi.mock('../../../components/portal-con-sesion', () => import('../../../pruebas/api-falsa'));

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Automatizaciones · error en la primera carga (#343)', () => {
  it('con 403 muestra la alerta, sin «Cargando automatizaciones…» ni «Cargando envíos…»', async () => {
    apiConError(403);
    render(<PantallaAutomatizaciones />);
    expect((await screen.findAllByText(MENSAJE_SIN_PERMISO)).length).toBeGreaterThan(0);
    expect(screen.queryByText('Cargando automatizaciones…')).toBeNull();
    expect(screen.queryByText('Cargando envíos…')).toBeNull();
    expect(document.querySelector('[aria-busy="true"]')).toBeNull();
  });

  it('si solo fallan los envíos, la lista de envíos no queda en «Cargando envíos…»', async () => {
    apiConError(500, { '/automatizaciones': { datos: [], catalogo: [] } });
    render(<PantallaAutomatizaciones />);
    expect(await screen.findByText('Ocurrió un error. Inténtalo de nuevo.')).toBeTruthy();
    expect(screen.queryByText('Cargando envíos…')).toBeNull();
    expect(screen.queryByText('Cargando automatizaciones…')).toBeNull();
  });
});
