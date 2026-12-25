import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Cotizacion } from './cotizacion';
import PaginaFeSeguros from './page';

// T-161 (#603): landing de FeSeguros con acceso a la plataforma de cursos (RN-LEA-01).

const escribir = (etiqueta: string, value: string) => {
  fireEvent.change(screen.getByLabelText(new RegExp(`^${etiqueta}`)), { target: { value } });
};

describe('T-161 · Landing de FeSeguros', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('lleva a la plataforma: Ingresar y el catálogo de cursos', () => {
    render(<PaginaFeSeguros />);
    const ingresar = screen.getAllByRole('link', { name: /^Ingresar.a mis cursos$/ });
    expect(ingresar.length).toBeGreaterThan(0);
    for (const a of ingresar) expect(a.getAttribute('href')).toBe('/ingresar');
    expect(screen.getByRole('link', { name: 'Trabajos en altura' }).getAttribute('href')).toBe(
      '/catalogo',
    );
    expect(screen.queryByRole('link', { name: /WhatsApp/ })).toBeNull();
  });

  it('RN-LEA-01: valida RUC y celular antes de pedir el resto, y envía todo a Leads', async () => {
    const pedir = vi.fn(() =>
      Promise.resolve(new Response(JSON.stringify({ mensaje: '¡Gracias!' }), { status: 201 })),
    );
    vi.stubGlobal('fetch', pedir);
    render(<Cotizacion />);
    escribir('RUC de tu empresa', '20512345670');
    escribir('Celular', '123');
    fireEvent.click(screen.getByRole('button', { name: 'Quiero cotizar' }));
    expect(screen.getByLabelText(/^RUC/).getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByLabelText(/^Celular/).getAttribute('aria-invalid')).toBe('true');
    expect(pedir).not.toHaveBeenCalled();

    escribir('RUC de tu empresa', '20512345671');
    escribir('Celular', '987654321');
    fireEvent.click(screen.getByRole('button', { name: 'Quiero cotizar' }));
    expect(document.activeElement).toBe(screen.getByLabelText(/^Empresa/));
    expect(pedir).not.toHaveBeenCalled();

    escribir('Empresa', 'Andina');
    fireEvent.click(screen.getByLabelText('Vida Ley'));
    fireEvent.click(screen.getByRole('button', { name: 'Enviar mi solicitud' }));
    await waitFor(() => {
      expect(screen.getByText('¡Gracias!')).toBeTruthy();
    });
    const [url, opciones] = pedir.mock.calls[0] as unknown as [string, { body: string }];
    expect(url).toBe('/v1/public/leads');
    expect(JSON.parse(opciones.body)).toMatchObject({
      ruc: '20512345671',
      empresa_nombre: 'Andina',
      mensaje: 'Le interesa: SCTR, Vida Ley, Escuela de Prevención.',
      acepta_privacidad: false,
    });
  });
});
