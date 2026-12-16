import { render, screen } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { apiConError, MENSAJE_SIN_PERMISO } from '../../../../../pruebas/api-falsa';
import { MatricularTrabajadores } from './matricular-trabajadores';
import { PantallaMatriculados } from './pantalla-matriculados';

vi.mock(
  '../../../../../components/portal-con-sesion',
  () => import('../../../../../pruebas/api-falsa'),
);

const CURSO = '00000000-0000-4000-8000-0000000000c1';

beforeAll(() => {
  // jsdom no abre <dialog> como modal.
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    this.open = false;
  };
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Matriculados · error en la primera carga (#343)', () => {
  it('con 403 muestra solo la alerta, sin «Cargando matriculados…»', async () => {
    apiConError(403);
    render(<PantallaMatriculados cursoId={CURSO} />);
    expect(await screen.findByText(MENSAJE_SIN_PERMISO)).toBeTruthy();
    expect(screen.queryByText('Cargando matriculados…')).toBeNull();
    expect(document.querySelector('[aria-busy="true"]')).toBeNull();
  });

  it('«Matricular trabajadores»: si falla la lista, no queda «Cargando trabajadores…»', async () => {
    apiConError(500, { '/sedes': [], '/puestos': [] });
    render(
      <MatricularTrabajadores
        cursoId={CURSO}
        empresaId={null}
        abierto
        onCerrar={() => undefined}
        onHecho={() => undefined}
      />,
    );
    expect(await screen.findByText('Ocurrió un error. Inténtalo de nuevo.')).toBeTruthy();
    expect(screen.queryByText('Cargando trabajadores…')).toBeNull();
  });
});
