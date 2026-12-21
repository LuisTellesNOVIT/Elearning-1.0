import { describe, expect, it } from 'vitest';
import { CURSOS, EVALUACION_SEMILLA } from '../datos-etapa-1.js';
import { CURSOS_CATALOGO } from '../datos-catalogo.js';

// T-104 (#498): los bancos de muestra de los 18 cursos tienen 60 preguntas, para que las 3 rondas
// de 20 no repitan ninguna (RN-EVA-02 y RN-EVA-05, P-188 #496). Las preguntas cumplen RN-BAN-02 a 05.

/** Comparación de RN-BAN-05: sin mayúsculas, tildes ni espacios dobles. */
const normalizar = (t: string) =>
  t.normalize('NFD').replace(/\p{M}/gu, '').replace(/\s+/g, ' ').trim().toLowerCase();

const BANCOS = [...CURSOS, ...CURSOS_CATALOGO].map((c) => [c.codigo, c.preguntas] as const);

describe('Bancos de muestra de 60 preguntas (T-104, #498)', () => {
  it('son los 18 cursos del catálogo', () => {
    expect(BANCOS).toHaveLength(18);
  });

  it.each(BANCOS)(
    '%s: 60 preguntas, 3 rondas de 20 sin repetir (RN-EVA-02, RN-EVA-05, P-188)',
    (_codigo, preguntas) => {
      expect(preguntas).toHaveLength(60);
      expect(preguntas.length).toBeGreaterThanOrEqual(
        EVALUACION_SEMILLA.intentos_max * EVALUACION_SEMILLA.cantidad_sorteo,
      );
    },
  );

  it.each(BANCOS)('%s: RN-BAN-05 sin enunciados repetidos en el banco', (_codigo, preguntas) => {
    const enunciados = preguntas.map((p) => normalizar(p.enunciado));
    expect(new Set(enunciados).size).toBe(preguntas.length);
  });

  it.each(BANCOS)(
    '%s: RN-BAN-04 dificultad y tipo; mezcla de 24 fáciles, 24 medias y 12 difíciles con los 3 tipos',
    (_codigo, preguntas) => {
      const cuenta = (campo: 'dificultad' | 'tipo', valor: string) =>
        preguntas.filter((p) => p[campo] === valor).length;
      expect([cuenta('dificultad', 'facil'), cuenta('dificultad', 'media')]).toEqual([24, 24]);
      expect(cuenta('dificultad', 'dificil')).toBe(12);
      for (const tipo of ['unica', 'multiple', 'verdadero_falso']) {
        expect(cuenta('tipo', tipo), tipo).toBeGreaterThanOrEqual(5);
      }
    },
  );

  it.each(BANCOS)(
    '%s: RN-BAN-02 y RN-BAN-03 en cada pregunta, todas «[MUESTRA]» (decisión #24)',
    (_codigo, preguntas) => {
      for (const p of preguntas) {
        expect(p.enunciado).toMatch(/^\[MUESTRA\] \S/);
        expect(p.enunciado.length).toBeGreaterThanOrEqual(10);
        expect(p.enunciado.length).toBeLessThanOrEqual(500);
        expect(p.retroalimentacion.trim().length).toBeGreaterThan(0);
        expect(p.retroalimentacion.length).toBeLessThanOrEqual(500);
        expect(new Set(p.alternativas.map(normalizar)).size).toBe(p.alternativas.length);
        for (const a of p.alternativas) {
          expect(a.trim().length).toBeGreaterThanOrEqual(1);
          expect(a.length).toBeLessThanOrEqual(250);
        }
        expect(new Set(p.correctas).size).toBe(p.correctas.length);
        for (const i of p.correctas) expect(p.alternativas[i]).toBeDefined();
        if (p.tipo === 'verdadero_falso') {
          expect(p.alternativas).toEqual(['Verdadero', 'Falso']);
          expect(p.correctas).toHaveLength(1);
        } else {
          expect([3, 4]).toContain(p.alternativas.length);
          if (p.tipo === 'unica') expect(p.correctas).toHaveLength(1);
          else expect(p.correctas.length).toBeGreaterThanOrEqual(2);
        }
      }
    },
  );
});
