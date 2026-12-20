import { describe, expect, it } from 'vitest';
import { indicadoresAvance } from './avance.js';
import {
  type ParReporteCurso,
  reporteCertificados,
  reportePorCurso,
} from './cursos-certificados.js';

const dia = (iso: string) => new Date(`${iso}T00:00:00Z`);
const par = (d: Partial<ParReporteCurso> & { usuario_id: string }): ParReporteCurso => ({
  sede_id: null,
  area_id: null,
  curso_id: 'epp',
  curso_titulo: 'EPP',
  alto_riesgo: false,
  obligatorio: true,
  usuario_activo: true,
  eliminado: false,
  estado: 'aprobado',
  fecha_limite: null,
  nota: null,
  nota_minima: 14,
  vence_en: null,
  ...d,
});
const curso = (curso_id: string, titulo: string, obligatorio = true) => ({
  curso_id,
  titulo,
  obligatorio,
  alto_riesgo: false,
});

describe('T-83 (#438) · Reportes «Por curso» (RN-REP-04, RN-CER-07)', () => {
  it('CP-REP-13: avance de RN-REP-04 y aprobación de RN-CER-07, cada una con su base', () => {
    const [epp] = reportePorCurso(
      [
        par({ usuario_id: 'a', nota: 16 }),
        par({ usuario_id: 'b', nota: 14, estado: 'por_vencer' }),
        par({ usuario_id: 'c', nota: 13.9, estado: 'desaprobado' }),
        par({ usuario_id: 'd', estado: 'no_iniciado' }),
        // Se autoinscribió: está inscrito y no cuenta para el avance.
        par({ usuario_id: 'e', obligatorio: false, estado: 'en_curso' }),
        // Inactivo: su nota sigue en Calificaciones; no cuenta como inscrito ni en el avance.
        par({ usuario_id: 'f', usuario_activo: false, nota: 18 }),
        // Eliminado y solo con matrículas cerradas: no cuentan en nada.
        par({ usuario_id: 'g', usuario_activo: false, eliminado: true, nota: 20 }),
        par({ usuario_id: 'h', estado: null, nota: 20 }),
      ],
      [curso('epp', 'EPP')],
    );
    expect(epp).toMatchObject({
      inscritos: 5,
      avance: { asignados: 4, cumplen: 2, porcentaje: 50 },
      evaluaciones: 4,
      aprobacion_pct: 75,
      nota_promedio: 15.5,
    });
  });

  it('CP-REP-13: la aprobación usa la nota mínima de cada fila', () => {
    const [f] = reportePorCurso(
      [
        par({ usuario_id: 'a', nota: 12, nota_minima: 11 }),
        par({ usuario_id: 'b', nota: 12, nota_minima: 16 }),
      ],
      [curso('epp', 'EPP')],
    );
    expect(f?.aprobacion_pct).toBe(50);
  });

  it('CP-REP-13: primero los obligatorios de menor a mayor avance; sin datos, «—» (null), no 0', () => {
    const filas = reportePorCurso(
      [
        par({ usuario_id: 'a' }),
        par({ usuario_id: 'a', curso_id: 'alt', estado: 'en_curso' }),
        par({ usuario_id: 'a', curso_id: 'rcp', obligatorio: false }),
      ],
      [
        curso('rcp', 'RCP', false),
        curso('loto', 'LOTO'),
        curso('epp', 'EPP'),
        curso('inc', 'Incendios', false),
        curso('alt', 'Altura'),
      ],
    );
    expect(filas.map((f) => f.curso_id)).toEqual(['alt', 'epp', 'loto', 'inc', 'rcp']);
    expect(filas.map((f) => f.avance.porcentaje)).toEqual([0, 100, null, null, null]);
    expect(filas.every((f) => f.aprobacion_pct === null && f.nota_promedio === null)).toBe(true);
  });
});

describe('T-83 (#438) · Reportes «Certificados y vencimientos» (RN-CER-04, RN-REP-04)', () => {
  const pares = [
    par({ usuario_id: 'a', estado: 'por_vencer', vence_en: dia('2026-12-31') }),
    par({ usuario_id: 'b', vence_en: dia('2027-01-01') }),
    par({ usuario_id: 'c', vence_en: dia('2027-11-30') }),
    par({ usuario_id: 'd', vence_en: dia('2027-12-01') }),
    // No obligatorio: también cuenta su certificado (P-100).
    par({ usuario_id: 'a', curso_id: 'rcp', obligatorio: false, vence_en: dia('2027-01-31') }),
    par({ usuario_id: 'e', estado: 'vencido', vence_en: dia('2026-11-30') }),
    par({ usuario_id: 'f', usuario_activo: false, vence_en: dia('2027-01-15') }),
    par({ usuario_id: 'g', estado: 'en_curso' }),
  ];

  it('CP-REP-14: 12 meses desde el mes en curso, con los bordes de mes; la suma da los vigentes', () => {
    const r = reporteCertificados(pares, dia('2026-12-20'));
    expect(r).toMatchObject({ vigentes: 5, por_vencer: 1, vencidos: 1, despues: 1 });
    expect(r.por_mes).toHaveLength(12);
    expect(r.por_mes[0]).toEqual({ mes: '2026-12', cantidad: 1 });
    expect(r.por_mes[1]).toEqual({ mes: '2027-01', cantidad: 2 });
    expect(r.por_mes[2]).toEqual({ mes: '2027-02', cantidad: 0 });
    expect(r.por_mes[11]).toEqual({ mes: '2027-11', cantidad: 1 });
    expect(r.por_mes.reduce((s, m) => s + m.cantidad, 0) + r.despues).toBe(r.vigentes);
  });

  it('CP-REP-14: las mismas cifras que el reporte de avance', () => {
    const hoy = dia('2026-12-20');
    const avance = indicadoresAvance({
      pares,
      hoy,
      periodo: { desde: '2026-12-01', hasta: '2026-12-20' },
      aprobaciones: [],
      cursosActivos: [],
    });
    const r = reporteCertificados(pares, hoy);
    expect(r.vigentes).toBe(avance.certificados_vigentes);
    expect({ vencidos: r.vencidos, por_vencer: r.por_vencer }).toEqual(avance.vencimientos);
  });

  it('CP-REP-14: uno que venció ayer y el job aún no actualiza queda en el mes en curso', () => {
    const r = reporteCertificados(
      [par({ usuario_id: 'a', estado: 'por_vencer', vence_en: dia('2026-12-31') })],
      dia('2027-01-01'),
    );
    expect(r.por_mes[0]).toEqual({ mes: '2027-01', cantidad: 1 });
  });

  it('CP-REP-14: sin certificados, 12 meses en 0', () => {
    const r = reporteCertificados([], dia('2026-01-31'));
    expect(r.por_mes.map((m) => m.mes).at(-1)).toBe('2026-12');
    expect(r).toMatchObject({ vigentes: 0, por_vencer: 0, vencidos: 0, despues: 0 });
  });
});
