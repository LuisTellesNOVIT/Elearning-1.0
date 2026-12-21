import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiConError } from '../../../pruebas/api-falsa';
import { PantallaMisCursos } from './pantalla-mis-cursos';

// T-93 (#471): renovación visual de Mis cursos. Mientras carga, la silueta de 6 tarjetas va dentro
// del mismo role="status" con aria-busy y el texto «Cargando tus cursos…» para el lector de
// pantalla; sin cursos, el componente Vacío con el texto de siempre. Si la carga falla, no queda
// ningún aria-busy (#343).

vi.mock('../../../components/portal-con-sesion', () => import('../../../pruebas/api-falsa'));
vi.mock('../../../lib/sesion', async (original) => ({
  ...(await original<object>()),
  tokenVigente: () => Promise.resolve({ token: 'token-de-prueba', tokens: {} }),
}));

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe('Mis cursos · renovación visual (T-93 #471)', () => {
  it('T-93: la carga muestra 6 tarjetas de silueta dentro de role="status" con «Cargando tus cursos…»', () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise<Response>(() => undefined)),
    );
    const { container } = render(<PantallaMisCursos />);
    const estado = screen.getByRole('status');
    expect(estado.getAttribute('aria-busy')).toBe('true');
    expect(estado.textContent).toBe('Cargando tus cursos…');
    // Cada tarjeta de silueta tiene su portada 16:9 y las siluetas no se leen.
    const portadas = estado.querySelectorAll('.fs-silueta--bloque');
    expect(portadas.length).toBeGreaterThanOrEqual(6);
    for (const s of estado.querySelectorAll('.fs-silueta')) {
      expect(s.closest('[aria-hidden="true"]')).not.toBeNull();
    }
    expect(container.querySelectorAll('[aria-busy="true"]')).toHaveLength(1);
  });

  it('T-93: sin cursos, el Vacío con «Aún no tienes cursos.» y el enlace al catálogo', async () => {
    apiConError(403, { '/me/matriculas': { datos: [], total: 0 } });
    render(<PantallaMisCursos />);
    expect(await screen.findByText('Aún no tienes cursos.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'catálogo' }).getAttribute('href')).toBe('/catalogo');
    expect(document.querySelector('.fs-vacio')).not.toBeNull();
  });

  it('#343: si la carga falla, se ve el error y no queda ningún aria-busy', async () => {
    apiConError(403);
    const { container } = render(<PantallaMisCursos />);
    expect(await screen.findByText('No tienes permiso para realizar esta acción.')).toBeTruthy();
    expect(container.querySelectorAll('[aria-busy="true"]')).toHaveLength(0);
  });
});
