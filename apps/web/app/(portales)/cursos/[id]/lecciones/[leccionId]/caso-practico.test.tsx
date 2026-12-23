import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CasoPractico, leerCaso } from './caso-practico';

const CASO =
  '<p>Raúl está en el suelo.</p>' +
  '<h3>¿Primero?</h3><ol><li>Correr<blockquote>Te expones.</blockquote></li><li><strong>Proteger</strong><blockquote>Primero tú.</blockquote></li></ol>' +
  '<h3>¿Después?</h3><ol><li><strong>Avisar</strong><blockquote>Al 106.</blockquote></li><li>Esperar<blockquote>No.</blockquote></li></ol>' +
  '<p>Bien hecho.</p>';

beforeEach(() => {
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      observe() {}
      disconnect() {}
    },
  );
});

describe('T-125 · caso práctico con decisiones', () => {
  it('RN-PRO-02: se completa al resolver la última decisión, no antes', () => {
    const onFinal = vi.fn();
    render(<CasoPractico html={CASO} onFinal={onFinal} />);
    expect(screen.getByText('Raúl está en el suelo.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Correr/ }));
    expect(screen.getByText('Te expones.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Siguiente/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Proteger/ }));
    fireEvent.click(screen.getByRole('button', { name: /Siguiente decisión/ }));
    expect(screen.getByRole('heading', { name: '¿Después?' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Avisar/ }));
    expect(onFinal).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Terminar el caso' }));
    expect(onFinal).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('heading', { name: 'Caso resuelto' })).toBeTruthy();
    expect(screen.getByText('Bien hecho.')).toBeTruthy();
  });

  it('sin el formato de decisiones se muestra como lectura', () => {
    expect(leerCaso('<p>Solo texto.</p>')).toBeNull();
    // Una decisión sin respuesta correcta no se puede resolver.
    expect(leerCaso('<h3>¿?</h3><ol><li>A</li><li>B</li></ol>')).toBeNull();
    render(<CasoPractico html="<p>Solo texto.</p>" onFinal={vi.fn()} />);
    expect(screen.getByText('Solo texto.')).toBeTruthy();
  });
});
