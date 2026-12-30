import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TEMAS, TOTAL_CURSOS } from './datos';
import PaginaGrandia, { metadata } from './page';

// T-179 (#635): landing de cursos de Grandia, con su propio ingreso (RN-LEA-01).

const escribir = (etiqueta: string, value: string) => {
  fireEvent.change(screen.getByLabelText(new RegExp(`^${etiqueta}`)), { target: { value } });
};

describe('T-179 · Landing de Grandia', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('T-179: lleva a su propio ingreso y muestra los 30 cursos', () => {
    render(<PaginaGrandia />);
    const ingresar = screen.getAllByRole('link', { name: /^Ingresar/ });
    expect(ingresar.length).toBeGreaterThan(0);
    for (const a of ingresar) expect(a.getAttribute('href')).toBe('/grandia/ingresar');
    const cursos = TEMAS.flatMap((t) => t.cursos);
    expect(TOTAL_CURSOS).toBe(30);
    expect(new Set(cursos.map(([codigo]) => codigo)).size).toBe(30);
    for (const [, titulo] of cursos) {
      expect(screen.getByRole('link', { name: titulo }).getAttribute('href')).toBe(
        '/catalogo?marca=grandia',
      );
    }
    expect(metadata.robots).toEqual({ index: false, follow: false });
  });

  it('T-179: es una EPS: no nombra a las otras marcas ni ofrece Vida Ley o sepelio', () => {
    const { container } = render(<PaginaGrandia />);
    expect(container.innerHTML).not.toMatch(/FeSeguros|SANNA|Vida Ley|sepelio|aseguradora\b/i);
  });

  it('RN-LEA-01: la solicitud llega a la bandeja de Grandia', async () => {
    const pedir = vi.fn(() =>
      Promise.resolve(new Response(JSON.stringify({ mensaje: '¡Gracias!' }), { status: 201 })),
    );
    vi.stubGlobal('fetch', pedir);
    render(<PaginaGrandia />);
    escribir('RUC de tu empresa', '20512345671');
    escribir('Celular', '987654321');
    fireEvent.click(screen.getByRole('button', { name: 'Quiero que me llamen' }));
    escribir('Empresa', 'Andina');
    fireEvent.click(screen.getByRole('button', { name: 'Enviar mi solicitud' }));
    await waitFor(() => {
      expect(screen.getByText('¡Gracias!')).toBeTruthy();
    });
    const [url, opciones] = pedir.mock.calls[0] as unknown as [string, { body: string }];
    expect(url).toBe('/v1/public/leads');
    expect(JSON.parse(opciones.body)).toMatchObject({
      marca: 'grandia',
      mensaje: 'Le interesa: Escuela de Prevención, SCTR Salud.',
    });
  });
});
