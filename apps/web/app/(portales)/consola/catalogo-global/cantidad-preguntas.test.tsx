import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  correctasParaAprobar,
  SelectorPreguntas,
} from '../../../admin/cursos/[id]/evaluacion/selector-preguntas';
import { CantidadPreguntas } from './cantidad-preguntas';

const pedir = vi.hoisted(() => vi.fn());
vi.mock('../../../admin/cursos/api', () => ({ pedir, ErrorApi: class extends Error {} }));

describe('Preguntas por evaluación (#565, RN-EVA-01)', () => {
  beforeEach(() => {
    pedir.mockReset();
    pedir.mockResolvedValue({ cursos: 18, cantidad_sorteo: 5, sin_cambio: [] });
  });

  it('cambia todos los cursos solo después de confirmar', async () => {
    render(<CantidadPreguntas />);
    const cinco = await screen.findByRole('button', { name: '5 preguntas en todos los cursos' });
    expect(cinco.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: '20 preguntas en todos los cursos' }));
    expect(pedir).toHaveBeenCalledTimes(1);
    pedir.mockResolvedValue({
      cursos: 18,
      cantidad_sorteo: null,
      sin_cambio: [{ id: '1', titulo: 'Curso corto', preguntas: 12 }],
    });
    fireEvent.click(screen.getByRole('button', { name: 'Cambiar todos' }));
    expect(await screen.findByText(/Curso corto \(12\)/)).toBeTruthy();
    expect(pedir).toHaveBeenLastCalledWith('/evaluaciones/cantidad-preguntas', {
      method: 'PUT',
      body: '{"cantidad_sorteo":20}',
    });
  });

  it('en un curso ofrece 5, 10 y 20, con las correctas para aprobar, y no las que no alcanzan', () => {
    const alCambiar = vi.fn();
    render(<SelectorPreguntas valor="5" enBanco={12} notaMinima={14} alCambiar={alCambiar} />);
    expect(screen.getByText('Aprueba con 4 correctas')).toBeTruthy();
    expect(screen.getByRole<HTMLInputElement>('radio', { name: '20 preguntas' }).disabled).toBe(
      true,
    );
    fireEvent.click(screen.getByRole('radio', { name: '10 preguntas' }));
    expect(alCambiar).toHaveBeenCalledWith('10');
    fireEvent.click(screen.getByRole('radio', { name: 'Otra cantidad' }));
    expect(screen.getByLabelText(/Preguntas por intento/)).toBeTruthy();
  });

  it('RN-EVA-03: correctas para llegar a la nota', () => {
    expect([5, 10, 20].map((n) => correctasParaAprobar(n, 14))).toEqual([4, 7, 14]);
    expect(correctasParaAprobar(5, 20)).toBe(5);
  });
});
