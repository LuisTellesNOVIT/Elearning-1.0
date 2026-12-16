import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiConError, MENSAJE_SIN_PERMISO } from '../../../pruebas/api-falsa';
import { PestanaSolicitudes, PestanaTrabajadores } from './pantalla-activacion';

afterEach(() => {
  vi.unstubAllGlobals();
});

// En Activación el error va a la alerta de la pantalla (avisar); la pestaña solo quita el «Cargando…».
describe('Activación · error en la primera carga de las pestañas (#343)', () => {
  it('Trabajadores: con 403 avisa el error y no queda «Cargando la planilla…»', async () => {
    apiConError(403);
    const avisar = vi.fn();
    render(
      <PestanaTrabajadores
        empresa={null}
        puedeDesbloquear={false}
        puedeReenviar={false}
        avisar={avisar}
        version={0}
        alCambiar={() => undefined}
      />,
    );
    await waitFor(() => {
      expect(avisar).toHaveBeenCalledWith({ tono: 'error', texto: MENSAJE_SIN_PERMISO });
    });
    expect(screen.queryByText('Cargando la planilla…')).toBeNull();
    expect(document.querySelector('[aria-busy="true"]')).toBeNull();
  });

  it('Solicitudes de acceso: con 403 avisa el error y no queda «Cargando solicitudes…»', async () => {
    apiConError(403);
    const avisar = vi.fn();
    render(<PestanaSolicitudes empresa={null} avisar={avisar} alCambiar={() => undefined} />);
    await waitFor(() => {
      expect(avisar).toHaveBeenCalledWith({ tono: 'error', texto: MENSAJE_SIN_PERMISO });
    });
    expect(screen.queryByText('Cargando solicitudes…')).toBeNull();
    expect(document.querySelector('[aria-busy="true"]')).toBeNull();
  });
});
