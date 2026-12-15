import { describe, expect, it } from 'vitest';
import {
  diasDesdeEmision,
  esSinArranque,
  estadoActivacionEmpresa,
  fechaEmision,
  MENSAJES_INCLUSION,
  transicionInclusionValida,
  validarMotivoDescarte,
  type EstadoInclusion,
} from '../index.js';

const d = (s: string): Date => new Date(`${s}T00:00:00Z`);

describe('RN-ACT-11 · 08 Inclusión SCTR (P-120 #219)', () => {
  const listadas: [EstadoInclusion, EstadoInclusion][] = [
    ['no_aplica', 'pendiente'],
    ['pendiente', 'enviada_emifast'],
    ['enviada_emifast', 'incluido'],
    ['pendiente', 'incluido'],
    ['descartado', 'incluido'],
    ['pendiente', 'descartado'],
    ['enviada_emifast', 'descartado'],
  ];

  it('acepta exactamente las 7 transiciones de 08', () => {
    const estados: EstadoInclusion[] = [
      'no_aplica',
      'pendiente',
      'enviada_emifast',
      'incluido',
      'descartado',
    ];
    for (const de of estados) {
      for (const a of estados) {
        const esperado = listadas.some(([x, y]) => x === de && y === a);
        expect(transicionInclusionValida(de, a), `${de} → ${a}`).toBe(esperado);
      }
    }
  });

  it('CP-ACT-36: solo una pendiente se envía a Emifast; una enviada no se reenvía', () => {
    expect(transicionInclusionValida('pendiente', 'enviada_emifast')).toBe(true);
    expect(transicionInclusionValida('enviada_emifast', 'enviada_emifast')).toBe(false);
    expect(transicionInclusionValida('descartado', 'enviada_emifast')).toBe(false);
  });

  it('CP-ACT-37: una descartada no vuelve a pendiente, pero se concilia a incluido', () => {
    expect(transicionInclusionValida('descartado', 'pendiente')).toBe(false);
    expect(transicionInclusionValida('descartado', 'incluido')).toBe(true);
    expect(transicionInclusionValida('incluido', 'descartado')).toBe(false);
  });

  it('CP-ACT-37 (P-149 #295): el motivo del descarte es obligatorio, de 3 a 200 caracteres', () => {
    expect(validarMotivoDescarte('No renovará con FeSeguros')).toBeNull();
    for (const malo of [undefined, null, '', '  ', 'no', 'x'.repeat(201), 42]) {
      expect(validarMotivoDescarte(malo)).toEqual({
        regla: 'RN-ACT-11',
        codigo: 'VALIDACION',
        mensaje: MENSAJES_INCLUSION.motivo,
      });
    }
    expect(MENSAJES_INCLUSION.motivo).toBe('Escribe el motivo del descarte (3 a 200 caracteres).');
  });
});

describe('RN-ACT-15 · sin arranque (decisión #41, P-149 #295)', () => {
  const hoy = d('2026-12-14');
  const emitida = (dias: number) => ({
    emitida_en: new Date(hoy.getTime() - dias * 86_400_000),
    vigencia_desde: d('2026-11-01'),
  });

  it('la emisión es emitida_en y, si no llegó, vigencia_desde', () => {
    expect(fechaEmision({ emitida_en: d('2026-12-07'), vigencia_desde: d('2026-12-01') })).toEqual(
      d('2026-12-07'),
    );
    expect(fechaEmision({ emitida_en: null, vigencia_desde: d('2026-12-07') })).toEqual(
      d('2026-12-07'),
    );
    expect(diasDesdeEmision({ emitida_en: null, vigencia_desde: d('2026-12-07') }, hoy)).toBe(7);
  });

  it('CP-ACT-15: emitida hace 7 días con 6 % queda sin arranque', () => {
    expect(esSinArranque({ poliza: emitida(7), porcentaje: 6, hoy })).toBe(true);
  });

  it('CP-ACT-24: sin emitida_en cuenta vigencia_desde de hace 7 días', () => {
    const poliza = { emitida_en: null, vigencia_desde: d('2026-12-07') };
    expect(esSinArranque({ poliza, porcentaje: 10, hoy })).toBe(true);
  });

  it('con 6 días, o con 15 % o más, no está sin arranque', () => {
    expect(esSinArranque({ poliza: emitida(6), porcentaje: 0, hoy })).toBe(false);
    expect(esSinArranque({ poliza: emitida(7), porcentaje: 15, hoy })).toBe(false);
    expect(esSinArranque({ poliza: emitida(30), porcentaje: 14, hoy })).toBe(true);
  });

  it('estado de la fila: Con sello, Sin arranque o En curso', () => {
    expect(
      estadoActivacionEmpresa({ poliza: emitida(30), porcentaje: 85, sello: 'otorgado', hoy }),
    ).toBe('con_sello');
    expect(
      estadoActivacionEmpresa({ poliza: emitida(8), porcentaje: 6, sello: 'en_progreso', hoy }),
    ).toBe('sin_arranque');
    expect(estadoActivacionEmpresa({ poliza: emitida(3), porcentaje: 0, sello: null, hoy })).toBe(
      'en_curso',
    );
    expect(
      estadoActivacionEmpresa({ poliza: emitida(30), porcentaje: 79, sello: 'perdido', hoy }),
    ).toBe('en_curso');
  });
});
