import { describe, expect, it } from 'vitest';
import { type FilaMatricula, resumenMatricula } from './presentacion.js';

/** Imita el Decimal de Prisma (NUMERIC): solo expone toString. */
const decimal = (v: string) => ({ toString: () => v });

const fila = (extra: Partial<FilaMatricula> = {}): FilaMatricula => ({
  id: 'm1',
  origen: 'admin',
  estado: 'en_curso',
  avance_pct: decimal('42.86'),
  nota_final: null,
  nota_minima: decimal('14.0'),
  fecha_limite: new Date('2027-01-31T00:00:00Z'),
  ...extra,
});

describe('Resumen de la matrícula (HU-T03 #63)', () => {
  it('RN-PRO-03 y CP-PRO-16: avance entero, fecha límite AAAA-MM-DD y marca obligatorio (#154)', () => {
    expect(resumenMatricula(fila(), true, [])).toEqual({
      id: 'm1',
      origen: 'admin',
      estado: 'en_curso',
      estado_visible: { codigo: 'en_curso', etiqueta: 'En curso' },
      avance_pct: 43,
      nota_final: null,
      nota_minima: 14,
      obligatorio: true,
      fecha_limite: '2027-01-31',
      puede_rendir_desde: null,
    });
    expect(resumenMatricula(fila({ origen: 'autoinscripcion' }), true, [])?.obligatorio).toBe(
      false,
    );
  });

  it('RN-CER-07: solo cuenta los intentos de esa matrícula; la cerrada no se muestra (#10)', () => {
    const enviado = new Date('2026-12-12T10:00:00Z');
    const intentos = [
      {
        matricula_id: 'm1',
        estado: 'enviado' as const,
        nota: decimal('12.0'),
        iniciado_en: enviado,
        enviado_en: enviado,
      },
      {
        matricula_id: 'otra',
        estado: 'enviado' as const,
        nota: decimal('18.0'),
        iniciado_en: enviado,
        enviado_en: enviado,
      },
    ];
    const r = resumenMatricula(fila({ estado: 'completado' }), false, intentos, 24);
    expect(r?.estado_visible.etiqueta).toBe('Desaprobado');
    expect(r?.puede_rendir_desde).toBe('2026-12-13T10:00:00.000Z');
    expect(resumenMatricula(fila({ estado: 'cerrado' }), false, [])).toBeNull();
  });
});
