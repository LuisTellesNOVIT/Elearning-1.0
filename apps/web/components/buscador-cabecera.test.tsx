import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BuscadorCabecera } from './buscador-cabecera';

// T-85 (#440; P-178 #433, punto 9): el buscador de la cabecera lleva al catálogo con `q`.

const push = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));

const campo = () => screen.getByLabelText<HTMLInputElement>('Buscar en el catálogo');

describe('Buscador de la cabecera (T-85 #440, CP-CUR-22)', () => {
  beforeEach(() => {
    push.mockClear();
  });

  it('CP-CUR-22: al enviar lleva al catálogo con la búsqueda, sin espacios de los lados', () => {
    render(<BuscadorCabecera />);
    fireEvent.change(campo(), { target: { value: '  RCP & altura ' } });
    fireEvent.submit(screen.getByRole('search'));
    expect(push).toHaveBeenCalledExactlyOnceWith('/catalogo?q=RCP+%26+altura');
    expect(campo().value).toBe('');
  });

  it('CP-CUR-22: con el campo vacío no navega', () => {
    render(<BuscadorCabecera />);
    fireEvent.change(campo(), { target: { value: '   ' } });
    fireEvent.submit(screen.getByRole('search'));
    expect(push).not.toHaveBeenCalled();
  });

  it('CP-CUR-22: la lupa abre el campo con el foco y lo cierra', () => {
    render(<BuscadorCabecera />);
    const lupa = screen.getByRole('button', { name: 'Abrir el buscador' });
    expect(lupa.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(lupa);
    expect(lupa.getAttribute('aria-expanded')).toBe('true');
    expect(document.activeElement).toBe(campo());
    fireEvent.click(lupa);
    expect(lupa.getAttribute('aria-expanded')).toBe('false');
  });
});
