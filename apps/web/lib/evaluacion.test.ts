import { describe, expect, it } from 'vitest';
import { textoDeRespuesta } from './evaluacion';

const vf = (correcta: boolean) => ({
  correcta,
  tipo: 'verdadero_falso' as const,
  alternativas: [
    { id: 'a', texto: 'Verdadero', es_correcta: false },
    { id: 'b', texto: 'Falso', es_correcta: true },
  ],
});

describe('T-173 · lo que dice cada pregunta calificada', () => {
  it('en salud, el verdadero o falso acertado nombra la respuesta', () => {
    expect(textoDeRespuesta(vf(true), true)).toBe('Correcto: es falso.');
    expect(textoDeRespuesta({ ...vf(true), tipo: 'unica' }, true)).toBe('Correcto.');
  });
  it('en FeSeguros y al fallar queda como estaba', () => {
    expect(textoDeRespuesta(vf(true), false)).toBe('Correcto.');
    expect(textoDeRespuesta(vf(false), true)).toBe('Respuesta correcta: Falso');
  });
});
