import { describe, expect, it } from 'vitest';
import { calificacionTrabajadorCurso } from '../certificacion/calificacion.js';
import type { EstadoVisible } from '../matricula/matricula.js';
import {
  avancePorSede,
  conteoVencimientos,
  cumplimiento,
  cursosCriticos,
  indicadoresCumplimiento,
  type ParTrabajadorCurso,
  trabajadoresAlDia,
} from './cumplimiento.js';

const dia = (iso: string) => new Date(`${iso}T00:00:00Z`);
const HOY = dia('2026-12-04');

const par = (
  usuario: string,
  estado: EstadoVisible | null,
  extra: Partial<ParTrabajadorCurso> = {},
): ParTrabajadorCurso => ({
  usuario_id: usuario,
  sede_id: 'planta',
  curso_id: 'SST',
  alto_riesgo: false,
  obligatorio: true,
  usuario_activo: true,
  estado,
  fecha_limite: null,
  ...extra,
});

describe('RN-REP-04 · cumplimiento (decisión #30)', () => {
  it('CP-REP-03: 7 de 10 = 70 %; cerrada, usuario inactivo y curso no obligatorio no cuentan', () => {
    const estados: EstadoVisible[] = [
      'aprobado',
      'aprobado',
      'aprobado',
      'aprobado',
      'aprobado',
      'aprobado',
      'por_vencer',
      'vencido',
      'en_curso',
      'no_iniciado',
    ];
    const pares = [
      ...estados.map((e, i) => par(`t${i}`, e, { sede_id: i < 5 ? 'planta' : 'oficina' })),
      par('cerrada', null),
      par('inactivo', 'aprobado', { usuario_activo: false }),
      par('t0', 'aprobado', { curso_id: 'RCP', obligatorio: false }),
    ];
    expect(cumplimiento(pares)).toEqual({ asignados: 10, cumplen: 7, porcentaje: 70 });
    // Cada sede con la misma fórmula: planta 5 de 5, oficina 2 de 5.
    expect(avancePorSede(pares)).toEqual([
      { sede_id: 'planta', asignados: 5, cumplen: 5, porcentaje: 100 },
      { sede_id: 'oficina', asignados: 5, cumplen: 2, porcentaje: 40 },
    ]);
    expect(cumplimiento([])).toEqual({ asignados: 0, cumplen: 0, porcentaje: null });
  });

  it('CP-REP-04: 2 al día (aprobado y en plazo); fecha límite vencida o Vencido no', () => {
    const pares = [
      par('aprobado', 'aprobado'),
      par('vencido', 'vencido'),
      par('atrasado', 'en_curso', { fecha_limite: dia('2026-12-03') }),
      par('en_plazo', 'en_curso', { fecha_limite: dia('2026-12-05') }),
    ];
    expect(trabajadoresAlDia(pares, HOY)).toEqual({ trabajadores: 4, al_dia: 2 });
    // Aprobó antes de la fecha límite: sigue al día.
    expect(
      trabajadoresAlDia([par('x', 'aprobado', { fecha_limite: dia('2026-11-01') })], HOY),
    ).toEqual({ trabajadores: 1, al_dia: 1 });
  });

  it('CP-REP-04: los 5 cursos con menor cumplimiento; ante empate, primero el de alto riesgo', () => {
    // 7 cursos: A 0 %, B 50 %, C 50 % alto riesgo, D 100 %, E 25 %, F 75 %, G 100 %.
    const curso = (id: string, cumplen: number, total: number, alto_riesgo = false) =>
      Array.from({ length: total }, (_, i) =>
        par(`${id}${i}`, i < cumplen ? 'aprobado' : 'vencido', {
          curso_id: id,
          curso_titulo: `Curso ${id}`,
          alto_riesgo,
        }),
      );
    const pares = [
      ...curso('A', 0, 2),
      ...curso('B', 1, 2),
      ...curso('C', 2, 4, true),
      ...curso('D', 2, 2),
      ...curso('E', 1, 4),
      ...curso('F', 3, 4),
      ...curso('G', 1, 1),
    ];
    expect(cursosCriticos(pares).map((c) => c.curso_id)).toEqual(['A', 'E', 'C', 'B', 'F']);
  });

  it('CP-REP-05: con dos matrículas del mismo curso, Juan cuenta una vez (100 %, 100 %, 50 %, 100 %)', () => {
    const creado = (iso: string) => new Date(`${iso}T12:00:00Z`);
    const certificado = (
      id: string,
      matricula_id: string,
      estado: 'vigente' | 'por_vencer' | 'vencido',
    ) => ({ id, matricula_id, estado, emitido_en: dia('2025-12-20'), vence_en: dia('2026-12-20') });
    const norma = par('norma', 'aprobado');
    const juan = (
      matriculas: Parameters<typeof calificacionTrabajadorCurso>[0],
      certificados: Parameters<typeof calificacionTrabajadorCurso>[1],
    ) => par('juan', calificacionTrabajadorCurso(matriculas, certificados)?.estado ?? null);
    const anterior = {
      id: 'ant',
      estado: 'aprobado' as const,
      nota_minima: 14,
      creado_en: creado('2025-11-01'),
    };
    const recert = (estado: 'no_iniciado' | 'en_curso' | 'aprobado') => ({
      id: 'rec',
      estado,
      nota_minima: 14,
      creado_en: creado('2026-11-20'),
    });

    // Al inicio: certificado por vencer y recertificación sin iniciar.
    const inicio = [
      norma,
      juan([anterior, recert('no_iniciado')], [certificado('c1', 'ant', 'por_vencer')]),
    ];
    expect(cumplimiento(inicio)).toEqual({ asignados: 2, cumplen: 2, porcentaje: 100 });
    // Mientras cursa.
    expect(
      cumplimiento([
        norma,
        juan([anterior, recert('en_curso')], [certificado('c1', 'ant', 'por_vencer')]),
      ]).porcentaje,
    ).toBe(100);
    // Vence sin aprobar: 1 de 2, no 1 de 3.
    expect(
      cumplimiento([
        norma,
        juan([anterior, recert('en_curso')], [certificado('c1', 'ant', 'vencido')]),
      ]),
    ).toEqual({ asignados: 2, cumplen: 1, porcentaje: 50 });
    // Aprueba la recertificación.
    expect(
      cumplimiento([
        norma,
        juan(
          [anterior, recert('aprobado')],
          [
            certificado('c1', 'ant', 'vencido'),
            { ...certificado('c2', 'rec', 'vigente'), emitido_en: dia('2026-12-22') },
          ],
        ),
      ]).porcentaje,
    ).toBe(100);
    // Un par repetido no cuenta dos veces.
    expect(cumplimiento([norma, norma]).asignados).toBe(1);
  });

  it('RN-REP-04: vencidos y por vencer se cuentan por trabajador y curso, de usuarios activos', () => {
    const pares = [
      par('a', 'vencido'),
      par('b', 'por_vencer'),
      par('c', 'por_vencer', { curso_id: 'RCP', obligatorio: false }),
      par('d', 'vencido', { usuario_activo: false }),
    ];
    expect(conteoVencimientos(pares)).toEqual({ vencidos: 1, por_vencer: 2 });
    expect(indicadoresCumplimiento(pares, HOY)).toMatchObject({
      cumplimiento: { asignados: 2, cumplen: 1, porcentaje: 50 },
      vencimientos: { vencidos: 1, por_vencer: 2 },
      trabajadores: { trabajadores: 2, al_dia: 1 },
    });
  });
});
