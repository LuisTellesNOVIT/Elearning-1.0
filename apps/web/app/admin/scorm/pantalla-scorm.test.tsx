import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiConError, MENSAJE_SIN_PERMISO } from '../../../pruebas/api-falsa';
import { PantallaContenidoScorm } from './pantalla-scorm';

vi.mock('../../../components/portal-con-sesion', () => import('../../../pruebas/api-falsa'));

afterEach(() => {
  vi.unstubAllGlobals();
});

// #343: un supervisor que entra por la URL recibe 403 y la pantalla no queda en «Cargando…».
describe('Contenido SCORM · error en la primera carga (#343)', () => {
  it('con 403 muestra solo la alerta, sin «Cargando paquetes SCORM…»', async () => {
    apiConError(403);
    render(<PantallaContenidoScorm />);
    expect(await screen.findByText(MENSAJE_SIN_PERMISO)).toBeTruthy();
    expect(screen.queryByText('Cargando paquetes SCORM…')).toBeNull();
    expect(document.querySelector('[aria-busy="true"]')).toBeNull();
  });

  it('con 500 muestra el mensaje de la API, sin estado de carga', async () => {
    apiConError(500);
    render(<PantallaContenidoScorm />);
    expect(await screen.findByText('Ocurrió un error. Inténtalo de nuevo.')).toBeTruthy();
    expect(screen.queryByText('Cargando paquetes SCORM…')).toBeNull();
  });
});
