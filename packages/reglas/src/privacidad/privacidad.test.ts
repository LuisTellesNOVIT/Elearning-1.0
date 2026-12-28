import { describe, expect, it } from 'vitest';
import {
  cifrasPorCurso,
  cursosOcultos,
  MENSAJES_PRIVACIDAD,
  nivelPrivacidad,
  type ParPrivado,
} from './index.js';

const par = (curso_id: string, i: number, hecho: boolean, familiar = false): ParPrivado => ({
  usuario_id: `u${String(i)}`,
  curso_id,
  estado: hecho ? 'aprobado' : 'en_curso',
  usuario_activo: true,
  familiar,
});
/** `total` personas en el curso y `hechos` que lo terminaron. */
const curso = (id: string, total: number, hechos: number): ParPrivado[] =>
  Array.from({ length: total }, (_, i) => par(id, i, i < hechos));
const SENSIBLES = new Set(['animo']);
const { pocas, reservado } = MENSAJES_PRIVACIDAD;

describe('RN-SEG-15 (T-172 #625): privacidad de los cursos de salud', () => {
  it('CP-SEG-23: el nivel sale del rol, del tipo de aseguradora y del tipo de empresa', () => {
    const nivel = (
      alcance: 'propio' | 'sede' | 'empresa' | 'aseguradora' | 'todo',
      tipo_aseguradora: 'seguros' | 'iafas',
      tipo_empresa: 'cliente' | 'plan_salud',
    ) => nivelPrivacidad({ alcance, tipo_aseguradora, tipo_empresa });
    for (const a of ['sede', 'empresa'] as const) {
      expect(nivel(a, 'iafas', 'plan_salud')).toBe('sensibles');
      expect(nivel(a, 'iafas', 'cliente')).toBe('cantidades');
      expect(nivel(a, 'seguros', 'cliente')).toBe('detalle');
    }
    for (const a of ['propio', 'aseguradora', 'todo'] as const) {
      expect(nivel(a, 'iafas', 'cliente')).toBe('detalle');
    }
  });

  it('CP-SEG-24: en un plan solo se ocultan los sensibles y se dan sus cifras', () => {
    const pares = [...curso('animo', 12, 6), ...curso('presion', 17, 1)];
    expect([...cursosOcultos(pares, 'sensibles', SENSIBLES)]).toEqual(['animo']);
    expect(cifrasPorCurso(pares, 'sensibles', SENSIBLES)).toEqual([
      {
        curso_id: 'animo',
        personas: { valor: 12, texto: '12' },
        terminaron: { valor: 6, texto: '6' },
      },
    ]);
    expect(cifrasPorCurso(pares, 'detalle', SENSIBLES)).toEqual([]);
    expect(cursosOcultos(pares, 'detalle', SENSIBLES).size).toBe(0);
  });

  it('CP-SEG-25: con menos de 5 no hay número, tampoco si se deduce de los que faltan', () => {
    const textos = (total: number, hechos: number, grupo = 30) => {
      const [f] = cifrasPorCurso(
        [...curso('animo', total, hechos), ...curso('presion', grupo, 1)],
        'sensibles',
        SENSIBLES,
      );
      return [f?.personas.texto, f?.terminaron.texto];
    };
    expect(textos(4, 4)).toEqual([pocas, pocas]);
    expect(textos(5, 0)).toEqual(['5', pocas]);
    expect(textos(12, 4)).toEqual(['12', pocas]);
    expect(textos(12, 9)).toEqual(['12', reservado]);
    expect(textos(12, 12)).toEqual(['12', reservado]);
    // Si en el grupo casi todos lo llevan, el número diría que lo lleva cualquiera de ellos.
    expect(textos(12, 6, 12)).toEqual([reservado, '6']);
    expect(textos(12, 6, 16)).toEqual([reservado, '6']);
    expect(textos(12, 6, 17)).toEqual(['12', '6']);
  });

  it('CP-SEG-26: una empresa cliente no ve familiares ni cursos con menos de 5, y nada sale por resta', () => {
    const pares = [
      ...curso('presion', 15, 8),
      ...curso('diabetes', 14, 6),
      ...curso('infarto', 13, 2),
      ...curso('chequeos', 4, 1),
      ...Array.from({ length: 6 }, (_, i) => par('chequeos', 50 + i, true, true)),
    ];
    expect([...cursosOcultos(pares, 'cantidades', SENSIBLES)].sort()).toEqual([
      'animo',
      'chequeos',
    ]);
    const filas = new Map(
      cifrasPorCurso(pares, 'cantidades', SENSIBLES).map((f) => [f.curso_id, f]),
    );
    expect(filas.get('chequeos')?.personas.texto).toBe(pocas);
    expect(filas.get('presion')?.terminaron.valor).toBe(8);
    // «Infarto» no tiene dato: se reserva también el siguiente, o saldría restando del total.
    expect(filas.get('infarto')?.terminaron.texto).toBe(pocas);
    expect(filas.get('diabetes')?.terminaron.texto).toBe(reservado);
  });
});
