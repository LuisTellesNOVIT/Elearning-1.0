import { describe, expect, it } from 'vitest';
import { calcularNps, promediosPorCategoria, type ValorRespondido } from '../index.js';

describe('RN-ENC-09 · promedio por categoría sobre 5', () => {
  it('CP-ENC-07: Contenido con estrellas 4 y NPS 8 = 4.0 / 5 «(2 preguntas)»', () => {
    const valores: ValorRespondido[] = [
      { pregunta_id: 'p1', categoria_id: 'contenido', tipo_respuesta: 'estrellas', valor: 4 },
      { pregunta_id: 'p2', categoria_id: 'contenido', tipo_respuesta: 'nps', valor: 8 },
    ];
    expect(promediosPorCategoria(valores)).toEqual([
      { categoria_id: 'contenido', promedio: 4, preguntas: 2, respuestas: 2 },
    ]);
  });

  it('RN-ENC-09: normaliza caritas sobre 3 y separa las categorías', () => {
    const valores: ValorRespondido[] = [
      { pregunta_id: 'p1', categoria_id: 'plataforma', tipo_respuesta: 'caritas', valor: 3 },
      { pregunta_id: 'p1', categoria_id: 'plataforma', tipo_respuesta: 'caritas', valor: 2 },
      { pregunta_id: 'p2', categoria_id: 'instructor', tipo_respuesta: 'estrellas', valor: 5 },
    ];
    expect(promediosPorCategoria(valores)).toEqual([
      { categoria_id: 'plataforma', promedio: 4.2, preguntas: 1, respuestas: 2 },
      { categoria_id: 'instructor', promedio: 5, preguntas: 1, respuestas: 1 },
    ]);
    expect(promediosPorCategoria([])).toEqual([]);
  });
});

describe('RN-ENC-10 · NPS', () => {
  it('CP-ENC-12: 10, 10, 9, 9, 9, 8, 8, 7, 6 y 0 → 50 % promotores − 20 % detractores = 30', () => {
    const nps = [10, 10, 9, 9, 9, 8, 8, 7, 6, 0].map((valor) => ({
      tipo_respuesta: 'nps' as const,
      valor,
    }));
    expect(calcularNps(nps)).toEqual({
      nps: 30,
      promotores: 5,
      pasivos: 3,
      detractores: 2,
      total: 10,
    });
  });

  it('CP-ENC-12: las respuestas de estrellas y caritas no cambian el NPS', () => {
    const nps = [10, 10, 9, 9, 9, 8, 8, 7, 6, 0].map((valor) => ({
      tipo_respuesta: 'nps' as const,
      valor,
    }));
    const otras = [
      { tipo_respuesta: 'estrellas' as const, valor: 1 },
      { tipo_respuesta: 'caritas' as const, valor: 1 },
    ];
    expect(calcularNps([...nps, ...otras]).nps).toBe(30);
    expect(calcularNps(otras)).toEqual({
      nps: null,
      promotores: 0,
      pasivos: 0,
      detractores: 0,
      total: 0,
    });
  });
});
