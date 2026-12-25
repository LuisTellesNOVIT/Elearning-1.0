import { describe, expect, it } from 'vitest';
import {
  LIMITES_EVALUACION,
  MENSAJES_EVALUACION,
  origenNotaMinima,
  validarEvaluacion,
} from './evaluacion.js';

const campos = (r: ReturnType<typeof validarEvaluacion>) =>
  r.ok ? [] : r.errores.map((e) => [e.campo, e.mensaje]);

describe('Configuración de la evaluación final (HU-A05, #69)', () => {
  it('CP-EVA-09 · RN-EVA-01: el sorteo va de 5 a 50 y no pasa de las preguntas del banco', () => {
    // Banco de 60: 4 y 51 no; 5 y 50 sí.
    for (const n of [4, 51]) {
      expect(campos(validarEvaluacion({ cantidad_sorteo: n }, 60))).toEqual([
        ['cantidad_sorteo', MENSAJES_EVALUACION.sorteoRango],
      ]);
    }
    for (const n of [5, 50]) expect(validarEvaluacion({ cantidad_sorteo: n }, 60).ok).toBe(true);
    // Banco de 32: 33 no (mensaje de RN-BAN-07); 32 sí.
    expect(campos(validarEvaluacion({ cantidad_sorteo: 33 }, 32))).toEqual([
      ['cantidad_sorteo', 'La evaluación sortea 33 preguntas, pero el banco solo tiene 32.'],
    ]);
    expect(validarEvaluacion({ cantidad_sorteo: 32 }, 32).ok).toBe(true);
  });

  it('RN-EVA-01: el sorteo es obligatorio y entero', () => {
    for (const n of [undefined, null, '10', 10.5, Number.NaN]) {
      expect(campos(validarEvaluacion({ cantidad_sorteo: n }, 60))).toEqual([
        ['cantidad_sorteo', MENSAJES_EVALUACION.sorteoRango],
      ]);
    }
  });

  it('RN-EVA-05 · RN-EVA-06 · RN-EVA-09: valores por defecto (P-75 #153)', () => {
    const r = validarEvaluacion({ cantidad_sorteo: 10 }, 20, 15.5);
    expect(r).toEqual({
      ok: true,
      evaluacion: {
        cantidad_sorteo: 10,
        nota_minima: 15.5,
        intentos_max: 3,
        espera_horas: 24,
        tiempo_limite_min: null,
        mostrar_respuestas: false,
      },
    });
  });

  it('RN-EVA-05: 3 intentos y 24 horas son fijos (P-75 #153)', () => {
    expect(campos(validarEvaluacion({ cantidad_sorteo: 10, intentos_max: 2 }, 20))).toEqual([
      ['intentos_max', MENSAJES_EVALUACION.intentos],
    ]);
    expect(campos(validarEvaluacion({ cantidad_sorteo: 10, espera_horas: 0 }, 20))).toEqual([
      ['espera_horas', MENSAJES_EVALUACION.espera],
    ]);
    expect(
      validarEvaluacion({ cantidad_sorteo: 10, espera_horas: 0 }, 20, undefined, true),
    ).toMatchObject({ ok: true, evaluacion: { espera_horas: 0 } });
    expect(
      validarEvaluacion({ cantidad_sorteo: 10, espera_horas: 12 }, 20, undefined, true).ok,
    ).toBe(false);
    expect(
      validarEvaluacion({ cantidad_sorteo: 10, intentos_max: 3, espera_horas: 24 }, 20).ok,
    ).toBe(true);
  });

  it('RN-EVA-06: tiempo límite vacío o de 5 a 180 minutos', () => {
    for (const t of [4, 181, 30.5, '30']) {
      expect(campos(validarEvaluacion({ cantidad_sorteo: 10, tiempo_limite_min: t }, 20))).toEqual([
        ['tiempo_limite_min', MENSAJES_EVALUACION.tiempo],
      ]);
    }
    for (const t of [null, 5, 180]) {
      expect(validarEvaluacion({ cantidad_sorteo: 10, tiempo_limite_min: t }, 20).ok).toBe(true);
    }
  });

  it('RN-EVA-04: nota mínima de 11.0 a 20.0 con un decimal', () => {
    for (const n of [10.9, 20.1, 14.55, '14', Number.POSITIVE_INFINITY]) {
      expect(campos(validarEvaluacion({ cantidad_sorteo: 10, nota_minima: n }, 20))).toEqual([
        ['nota_minima', MENSAJES_EVALUACION.notaRango],
      ]);
    }
    for (const n of [11, 14.5, 20, 16.1]) {
      const r = validarEvaluacion({ cantidad_sorteo: 10, nota_minima: n }, 20);
      expect(r.ok && r.evaluacion.nota_minima).toBe(n);
    }
  });

  it('RN-EVA-09: mostrar_respuestas es booleano', () => {
    expect(
      campos(validarEvaluacion({ cantidad_sorteo: 10, mostrar_respuestas: 'sí' }, 20)),
    ).toEqual([['mostrar_respuestas', MENSAJES_EVALUACION.mostrar]]);
    const r = validarEvaluacion({ cantidad_sorteo: 10, mostrar_respuestas: true }, 20);
    expect(r.ok && r.evaluacion.mostrar_respuestas).toBe(true);
  });

  it('junta todos los errores de una vez', () => {
    const r = validarEvaluacion(
      { cantidad_sorteo: 3, nota_minima: 25, intentos_max: 5, tiempo_limite_min: 1 },
      20,
    );
    expect(campos(r).map(([c]) => c)).toEqual([
      'cantidad_sorteo',
      'nota_minima',
      'intentos_max',
      'tiempo_limite_min',
    ]);
  });

  it('RN-EVA-04 (decisión #21): la nota mínima de la matrícula sale de la empresa o de la evaluación', () => {
    expect(origenNotaMinima(null)).toBe('empresa');
    expect(origenNotaMinima('0a3a6f43-8c49-4e46-a0a3-0f1f2b3c4d5e')).toBe('evaluacion');
  });

  it('los límites son los de la propuesta de P-75', () => {
    expect(LIMITES_EVALUACION).toMatchObject({ intentos: 3, esperaHoras: 24, tiempoMaximo: 180 });
  });
});
