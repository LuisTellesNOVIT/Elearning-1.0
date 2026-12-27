import { describe, expect, it } from 'vitest';
import { CURSOS, EVALUACION_SEMILLA } from '../datos-etapa-1.js';
import { CURSOS_CATALOGO } from '../datos-catalogo.js';
import { CURSOS_NUEVOS } from '../datos-nuevos.js';
import { CURSOS_SALUD } from '../datos-salud.js';

// T-104 (#498): los bancos de muestra de los 36 cursos tienen 60 preguntas, para que las 3 rondas
// de 20 no repitan ninguna (RN-EVA-02 y RN-EVA-05, P-188 #496). Las preguntas cumplen RN-BAN-02 a 05.

/** Comparación de RN-BAN-05: sin mayúsculas, tildes ni espacios dobles. */
const normalizar = (t: string) =>
  t.normalize('NFD').replace(/\p{M}/gu, '').replace(/\s+/g, ' ').trim().toLowerCase();

const BANCOS = [...CURSOS, ...CURSOS_CATALOGO, ...CURSOS_NUEVOS, ...CURSOS_SALUD].map(
  (c) => [c.codigo, c.preguntas] as const,
);

describe('Bancos de muestra de 60 preguntas (T-104, #498)', () => {
  it('son los 18 cursos del catálogo, los 12 nuevos (T-156, T-164, T-166) y los 6 de salud (T-174)', () => {
    expect(BANCOS).toHaveLength(36);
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
    '%s: RN-BAN-02 y RN-BAN-03 en cada pregunta, con «[MUESTRA]» salvo en salud (decisión #24)',
    (codigo, preguntas) => {
      const deSalud = CURSOS_SALUD.some((c) => c.codigo === codigo);
      for (const p of preguntas) {
        expect(p.enunciado).toMatch(deSalud ? /^(?!\[MUESTRA\])\S/ : /^\[MUESTRA\] \S/);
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

// T-145 (#578): la respuesta no se adivina por su forma. Antes, en 81 % de las preguntas de opción
// única la correcta era la alternativa más larga.
describe('Bancos sin pistas en la forma de las alternativas (T-145, #578)', () => {
  it.each(BANCOS)('%s: la correcta no destaca por largo ni por posición', (_codigo, preguntas) => {
    const unicas = preguntas.filter((p) => p.tipo === 'unica');
    const correcta = (p: (typeof unicas)[number]) => p.correctas[0] ?? 0;
    const extremo = (elige: (...n: number[]) => number) =>
      unicas.filter((p) => {
        const largos = p.alternativas.map((a) => a.length);
        const tope = elige(...largos);
        return largos[correcta(p)] === tope && largos.filter((l) => l === tope).length === 1;
      }).length / unicas.length;
    expect(extremo(Math.max)).toBeLessThanOrEqual(0.4);
    expect(extremo(Math.min)).toBeLessThanOrEqual(0.4);
    for (const posicion of [0, 1, 2]) {
      const parte = unicas.filter((p) => correcta(p) === posicion).length / unicas.length;
      expect(parte).toBeGreaterThanOrEqual(0.25);
      expect(parte).toBeLessThanOrEqual(0.42);
    }
    const vf = preguntas.filter((p) => p.tipo === 'verdadero_falso');
    const verdaderas = vf.filter((p) => p.correctas[0] === 0).length / vf.length;
    expect(verdaderas).toBeGreaterThanOrEqual(0.35);
    expect(verdaderas).toBeLessThanOrEqual(0.65);
  });
});
