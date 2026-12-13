import { describe, expect, it } from 'vitest';
import {
  leccionParaContinuar,
  MENSAJES_RESENA,
  normalizarComentario,
  resumirValoraciones,
  validarDatosResena,
  validarPuedeResenar,
} from './resena.js';

describe('RN-PRO-09 · datos de la reseña (422)', () => {
  it('CP-PRO-06: sin estrellas o fuera de 1 a 5 responde «Elige de 1 a 5 estrellas.»', () => {
    for (const estrellas of [undefined, null, 0, 6, 3.5, '4', Number.NaN]) {
      const r = validarDatosResena(estrellas, null);
      expect(r.ok).toBe(false);
      if (!r.ok) {
        expect(r.error).toEqual({
          regla: 'RN-PRO-09',
          codigo: 'VALIDACION',
          mensaje: 'Elige de 1 a 5 estrellas.',
        });
      }
    }
  });

  it('acepta de 1 a 5 estrellas con o sin comentario', () => {
    for (const estrellas of [1, 2, 3, 4, 5]) {
      expect(validarDatosResena(estrellas, undefined)).toEqual({
        ok: true,
        valor: { estrellas, comentario: null },
      });
    }
  });

  it('CP-PRO-17 (propuesto): el comentario admite 600 caracteres y rechaza 601', () => {
    expect(validarDatosResena(4, 'a'.repeat(600)).ok).toBe(true);
    const r = validarDatosResena(4, 'a'.repeat(601));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.mensaje).toBe(MENSAJES_RESENA.comentarioLargo);
  });

  it('cuenta caracteres, no unidades UTF-16, y no cuenta los espacios de los lados', () => {
    expect(validarDatosResena(5, '👷'.repeat(600)).ok).toBe(true);
    expect(validarDatosResena(5, `  ${'ñ'.repeat(600)}  `).ok).toBe(true);
  });

  it('un comentario vacío o de espacios se guarda como null', () => {
    expect(normalizarComentario('   ')).toBeNull();
    expect(normalizarComentario(null)).toBeNull();
    expect(normalizarComentario('  Muy claro.  ')).toBe('Muy claro.');
  });
});

describe('RN-PRO-09 · quién puede reseñar (409)', () => {
  const conflicto = {
    regla: 'RN-PRO-09',
    codigo: 'CONFLICTO',
    mensaje: MENSAJES_RESENA.sinAvance,
  };

  it('CP-PRO-17 (propuesto): con avance 0 % o sin matrícula responde 409', () => {
    for (const matriculas of [[], [{ estado: 'no_iniciado' as const, avance_pct: 0 }]]) {
      const r = validarPuedeResenar(matriculas);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error).toEqual(conflicto);
    }
  });

  it('con avance mayor que 0 puede reseñar, también si ya aprobó o venció', () => {
    expect(validarPuedeResenar([{ estado: 'en_curso', avance_pct: 30 }]).ok).toBe(true);
    expect(validarPuedeResenar([{ estado: 'aprobado', avance_pct: 100 }]).ok).toBe(true);
    expect(validarPuedeResenar([{ estado: 'vencido', avance_pct: 100 }]).ok).toBe(true);
  });

  it('una matrícula cerrada no cuenta; cuenta la abierta antes que la más reciente', () => {
    expect(validarPuedeResenar([{ estado: 'cerrado', avance_pct: 80 }]).ok).toBe(false);
    expect(
      validarPuedeResenar([
        { estado: 'aprobado', avance_pct: 100 },
        { estado: 'no_iniciado', avance_pct: 0 },
      ]).ok,
    ).toBe(false);
  });
});

describe('«Continuar curso» (supuesto 3 de #163)', () => {
  it('CP-CUR-13 (propuesto): abre la primera lección no completada del temario', () => {
    const lecciones = [
      { id: 'l1', progreso: 'completada' as const },
      { id: 'l2', progreso: 'completada' as const },
      { id: 'l3', progreso: 'en_curso' as const },
      { id: 'l4', progreso: 'pendiente' as const },
    ];
    expect(leccionParaContinuar(lecciones)).toBe('l3');
  });

  it('con todas completadas vuelve a la primera; sin lecciones, null', () => {
    expect(
      leccionParaContinuar([
        { id: 'l1', progreso: 'completada' },
        { id: 'l2', progreso: 'completada' },
      ]),
    ).toBe('l1');
    expect(leccionParaContinuar([])).toBeNull();
  });
});

describe('Resumen de valoraciones', () => {
  it('CP-CUR-13 (propuesto): promedio con un decimal y distribución de 5 a 1', () => {
    const r = resumirValoraciones([
      { estrellas: 4, cantidad: 1 },
      { estrellas: 5, cantidad: 1 },
    ]);
    expect(r.promedio).toBe(4.5);
    expect(r.total).toBe(2);
    expect(r.distribucion).toEqual([
      { estrellas: 5, cantidad: 1 },
      { estrellas: 4, cantidad: 1 },
      { estrellas: 3, cantidad: 0 },
      { estrellas: 2, cantidad: 0 },
      { estrellas: 1, cantidad: 0 },
    ]);
  });

  it('sin reseñas el promedio es null', () => {
    expect(resumirValoraciones([])).toMatchObject({ promedio: null, total: 0 });
  });

  it('redondea a un decimal', () => {
    expect(
      resumirValoraciones([
        { estrellas: 5, cantidad: 2 },
        { estrellas: 4, cantidad: 1 },
      ]).promedio,
    ).toBe(4.7);
  });
});
