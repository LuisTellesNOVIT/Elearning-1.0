import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CURSOS } from './datos';
import PaginaSanna, { metadata } from './page';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('T-173 (#626): landing de la Escuela de Salud', () => {
  it('T-173: lleva a su login, no aparece en buscadores y muestra 6 cursos y 14 próximos', () => {
    render(<PaginaSanna />);
    for (const enlace of screen.getAllByRole('link', { name: /^Ingresar/ })) {
      expect(enlace.getAttribute('href')).toBe('/sanna/ingresar');
    }
    expect(metadata.robots).toEqual({ index: false, follow: false });
    expect(CURSOS.filter((c) => c.disponible)).toHaveLength(6);
    expect(CURSOS).toHaveLength(20);
    for (const c of CURSOS) {
      const titulo = c.disponible ? { selector: 'h3' } : { selector: 'strong' };
      expect(screen.getByText(c.titulo, titulo)).toBeTruthy();
    }
  });

  it('T-173: «¿Qué quieres cuidar hoy?» cambia de tema con clic y con las flechas', () => {
    render(<PaginaSanna />);
    const panel = () => within(screen.getByRole('tabpanel'));
    expect(panel().getByText('Presión alta: mídela y contrólala')).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: 'Mi mente' }));
    expect(panel().getByText('Dormir bien')).toBeTruthy();
    fireEvent.keyDown(screen.getByRole('tab', { name: 'Mi mente' }), { key: 'ArrowRight' });
    const siguiente = screen.getByRole('tab', { name: 'A mis padres y abuelos' });
    expect(siguiente.getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(siguiente);
  });

  it('T-173: el contacto no envía nada y lo dice', () => {
    const pedir = vi.fn();
    vi.stubGlobal('fetch', pedir);
    render(<PaginaSanna />);
    const formulario = screen.getByRole('form', { name: '¿Te ayudamos?' });
    expect(within(formulario).getByText(/no se envía ni se guarda/)).toBeTruthy();
    fireEvent.submit(formulario);
    expect(within(formulario).getByRole('status').textContent).toContain('No se envió');
    expect(pedir).not.toHaveBeenCalled();
  });
});
