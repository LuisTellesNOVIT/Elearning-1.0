import { describe, expect, it } from 'vitest';
import { horasDeContenido } from './api';

describe('Rutas · horas de contenido de la lista (T-78 #423, P-178 #431)', () => {
  it('HU-A07 · suma de duraciones en horas con un decimal, como el prototipo', () => {
    expect(horasDeContenido(180)).toBe('3 h');
    expect(horasDeContenido(90)).toBe('1.5 h');
    expect(horasDeContenido(45)).toBe('0.8 h');
    expect(horasDeContenido(0)).toBe('0 h');
    expect(horasDeContenido(60 * 1234 + 30)).toBe('1,234.5 h');
  });
});
