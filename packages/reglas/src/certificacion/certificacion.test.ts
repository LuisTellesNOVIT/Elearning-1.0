import { describe, expect, it } from 'vitest';
import type { IntentoResumen } from '../matricula/matricula.js';
import { calificacionTrabajadorCurso, requiereAccion } from './calificacion.js';
import { MARCAS } from '../marcas/registro.js';
import {
  ALFABETO_CROCKFORD,
  calcularVenceEn,
  diasParaVencer,
  esCodigoCertificado,
  estadoPorFechas,
  fechaDeLima,
  generarCodigoCertificado,
  transicionCertificado,
  transicionesDelDia,
} from './certificado.js';

const dia = (iso: string) => new Date(`${iso}T00:00:00Z`);

describe('RN-CER-03 · código del certificado (decisión #27)', () => {
  it('CP-CER-04: cumple FS-SST-2026-<8 caracteres> sin I, L, O ni U', () => {
    for (let i = 0; i < 200; i++) {
      const codigo = generarCodigoCertificado('SST', 2026, null);
      expect(codigo).toMatch(/^FS-SST-2026-[0-9A-HJKMNP-TV-Z]{8}$/);
      expect(codigo.slice(12)).not.toMatch(/[ILOU]/);
      expect(esCodigoCertificado(codigo)).toBe(true);
    }
  });

  it('CP-CER-04: dos códigos seguidos son distintos y no consecutivos', () => {
    const codigos = new Set(
      Array.from({ length: 500 }, () => generarCodigoCertificado('SST', 2026, null)),
    );
    expect(codigos.size).toBe(500);
    const [a, b] = [
      generarCodigoCertificado('SST', 2026, null),
      generarCodigoCertificado('SST', 2026, null),
    ];
    const valor = (c: string) =>
      Array.from(c.slice(12)).reduce((n, ch) => n * 32 + ALFABETO_CROCKFORD.indexOf(ch), 0);
    expect(Math.abs(valor(a) - valor(b))).toBeGreaterThan(1);
  });

  it('RN-CER-03: el alfabeto Crockford tiene 32 símbolos sin I, L, O ni U', () => {
    expect(ALFABETO_CROCKFORD).toHaveLength(32);
    expect(new Set(ALFABETO_CROCKFORD).size).toBe(32);
    expect(ALFABETO_CROCKFORD).not.toMatch(/[ILOU]/);
  });

  it('RN-CER-03: con bytes fijos el código es reproducible (semilla)', () => {
    const bytes = () => Uint8Array.from([0, 1, 2, 31, 32, 63, 200, 255]);
    expect(generarCodigoCertificado('LOTO', 2025, 'feseguros', bytes)).toBe(
      'FS-LOTO-2025-012Z0Z8Z',
    );
  });

  it('RN-CUR-08: rechaza un código de curso o un año inválidos', () => {
    expect(() => generarCodigoCertificado('s', 2026, null)).toThrow();
    expect(() => generarCodigoCertificado('SSTSST1', 2026, null)).toThrow();
    expect(() => generarCodigoCertificado('SST', 26, null)).toThrow();
    expect(esCodigoCertificado('FS-RCP-2025-2041')).toBe(false);
    expect(esCodigoCertificado('FS-SST-2026-7KQ2M9XI')).toBe(false);
    expect(esCodigoCertificado('FS-SST-2026-7KQ2M9XA')).toBe(true);
  });

  it('RN-CER-03 (T-172 #625): el prefijo es el de la marca y ninguna otra sigla vale', () => {
    expect(generarCodigoCertificado('PRESIO', 2026, 'sanna')).toMatch(/^SN-PRESIO-2026-/);
    expect(generarCodigoCertificado('SST', 2026, 'feseguros')).toMatch(/^FS-SST-2026-/);
    // Una aseguradora sin paleta propia se ve como la predeterminada, también en el código.
    expect(generarCodigoCertificado('SST', 2026, 'marca-9')).toMatch(/^FS-/);
    expect(esCodigoCertificado('SN-PRESIO-2026-7KQ2M9XA')).toBe(true);
    expect(esCodigoCertificado('XX-SST-2026-7KQ2M9XA')).toBe(false);
    const prefijos = Object.values(MARCAS).map((m) => m.prefijoCertificado);
    expect(new Set(prefijos).size).toBe(prefijos.length);
  });
});

describe('RN-CER-02 · vigencia', () => {
  it('vence 12 meses después de la emisión (Excel oficial: 13/11/2025 → 13/11/2026)', () => {
    expect(calcularVenceEn(dia('2025-11-13'))).toEqual(dia('2026-11-13'));
    expect(calcularVenceEn(dia('2026-01-31'), 1)).toEqual(dia('2026-02-28'));
    expect(calcularVenceEn(dia('2024-02-29'))).toEqual(dia('2025-02-28'));
    expect(calcularVenceEn(dia('2026-06-15'), 24)).toEqual(dia('2028-06-15'));
    expect(() => calcularVenceEn(dia('2026-06-15'), 0)).toThrow();
  });

  it('fechaDeLima: el día de Lima de un instante (UTC−5)', () => {
    expect(fechaDeLima(new Date('2026-12-05T04:59:00Z'))).toEqual(dia('2026-12-04'));
    expect(fechaDeLima(new Date('2026-12-05T05:05:00Z'))).toEqual(dia('2026-12-05'));
  });
});

describe('RN-CER-04 · estado por fechas (decisión #26)', () => {
  const hoy = dia('2026-12-04');

  it('vigente, por vencer con ≤ N días y vencido al pasar vence_en', () => {
    expect(estadoPorFechas(dia('2027-01-04'), hoy, 30)).toBe('vigente');
    expect(estadoPorFechas(dia('2027-01-03'), hoy, 30)).toBe('por_vencer');
    expect(estadoPorFechas(dia('2026-12-04'), hoy, 30)).toBe('por_vencer');
    expect(estadoPorFechas(dia('2026-12-03'), hoy, 30)).toBe('vencido');
    expect(diasParaVencer(dia('2026-12-03'), hoy)).toBe(-1);
  });

  it('CP-CER-08: otra empresa con la alerta en 60 días', () => {
    expect(estadoPorFechas(dia('2027-02-02'), hoy, 60)).toBe('por_vencer');
    expect(estadoPorFechas(dia('2027-02-02'), hoy, 30)).toBe('vigente');
  });

  it('CP-CER-05: el job pasa a por_vencer una sola vez; vencido y revocado no cambian', () => {
    expect(transicionesDelDia('vigente', dia('2027-01-03'), hoy, 30)).toEqual(['por_vencer']);
    // Segunda corrida: ya está por vencer y aún no vence.
    expect(transicionesDelDia('por_vencer', dia('2027-01-03'), dia('2026-12-05'), 30)).toEqual([]);
    expect(transicionesDelDia('por_vencer', dia('2026-12-03'), hoy, 30)).toEqual(['vencido']);
    expect(transicionesDelDia('vigente', dia('2026-12-01'), hoy, 30)).toEqual([
      'por_vencer',
      'vencido',
    ]);
    expect(transicionesDelDia('vencido', dia('2026-12-01'), hoy, 30)).toEqual([]);
    expect(transicionesDelDia('revocado', dia('2026-12-01'), hoy, 30)).toEqual([]);
  });

  it('08: solo las transiciones del diagrama; otra responde 409 TRANSICION_INVALIDA', () => {
    expect(transicionCertificado('vigente', 'por_vencer').ok).toBe(true);
    expect(transicionCertificado('por_vencer', 'vencido').ok).toBe(true);
    expect(transicionCertificado('vigente', 'revocado').ok).toBe(true);
    expect(transicionCertificado('por_vencer', 'revocado').ok).toBe(true);
    for (const [de, a] of [
      ['vencido', 'revocado'],
      ['revocado', 'vigente'],
      ['vencido', 'vigente'],
      ['vigente', 'vencido'],
    ] as const) {
      const r = transicionCertificado(de, a);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error.codigo).toBe('TRANSICION_INVALIDA');
    }
  });
});

describe('RN-CER-07 · estado por trabajador y curso (decisión #29, P-96 y P-97)', () => {
  const m = (
    id: string,
    estado: Parameters<typeof calificacionTrabajadorCurso>[0][number]['estado'],
    creado: string,
    intentos: IntentoResumen[] = [],
  ) => ({ id, estado, nota_minima: 14, creado_en: new Date(`${creado}T12:00:00Z`), intentos });
  const c = (
    id: string,
    matricula_id: string,
    estado: 'vigente' | 'por_vencer' | 'vencido' | 'revocado',
    emitido: string,
  ) => ({
    id,
    matricula_id,
    estado,
    emitido_en: dia(emitido),
    vence_en: calcularVenceEn(dia(emitido)),
  });
  const intento = (nota: number, enviado: string): IntentoResumen => ({
    estado: 'enviado',
    nota,
    iniciado_en: new Date(`${enviado}T14:00:00Z`),
    enviado_en: new Date(`${enviado}T14:30:00Z`),
  });

  it('CP-CAL-07: completado con nota 12 y intentos disponibles es Desaprobado con fecha; sin intentos, En curso', () => {
    const desaprobado = calificacionTrabajadorCurso([
      m('a', 'completado', '2026-11-01', [intento(12, '2026-12-01')]),
    ]);
    expect(desaprobado?.estado).toBe('desaprobado');
    expect(desaprobado?.puede_rendir_desde).toEqual(new Date('2026-12-02T14:30:00Z'));
    expect(requiereAccion('desaprobado')).toBe(true);

    const sinIntentos = calificacionTrabajadorCurso([m('b', 'completado', '2026-11-01')]);
    expect(sinIntentos?.estado).toBe('en_curso');
    expect(requiereAccion('en_curso')).toBe(false);
  });

  it('P-96: con recertificación en curso manda el certificado más reciente, en una sola fila', () => {
    const fila = calificacionTrabajadorCurso(
      [m('ant', 'aprobado', '2025-11-01'), m('rec', 'en_curso', '2026-11-20')],
      [c('c1', 'ant', 'por_vencer', '2025-12-11')],
    );
    expect(fila).toEqual({
      estado: 'por_vencer',
      puede_rendir_desde: null,
      matricula_id: 'ant',
      certificado_id: 'c1',
      certificado_revocado: false,
      recertificacion_matricula_id: 'rec',
    });
    // Vence sin aprobar: Vencido, aunque la recertificación esté desaprobada.
    expect(
      calificacionTrabajadorCurso(
        [m('ant', 'aprobado', '2025-11-01'), m('rec', 'desaprobado', '2026-11-20')],
        [c('c1', 'ant', 'vencido', '2025-11-13')],
      )?.estado,
    ).toBe('vencido');
    // Aprueba la recertificación: su certificado nuevo es el más reciente.
    const aprobada = calificacionTrabajadorCurso(
      [m('ant', 'aprobado', '2025-11-01'), m('rec', 'aprobado', '2026-11-20')],
      [c('c1', 'ant', 'vencido', '2025-11-13'), c('c2', 'rec', 'vigente', '2026-12-10')],
    );
    expect(aprobada).toMatchObject({
      estado: 'aprobado',
      matricula_id: 'rec',
      certificado_id: 'c2',
      recertificacion_matricula_id: null,
    });
  });

  it('P-97: el certificado revocado más reciente se ve Vencido y entra en «Requieren acción»', () => {
    const fila = calificacionTrabajadorCurso(
      [m('ant', 'aprobado', '2026-01-01')],
      [c('c1', 'ant', 'revocado', '2026-02-01')],
    );
    expect(fila).toMatchObject({ estado: 'vencido', certificado_revocado: true });
    expect(requiereAccion('vencido')).toBe(true);
  });

  it('decisión #10: las matrículas cerradas no se muestran', () => {
    expect(calificacionTrabajadorCurso([m('x', 'cerrado', '2026-01-01')])).toBeNull();
    expect(
      calificacionTrabajadorCurso(
        [m('x', 'cerrado', '2026-01-01'), m('y', 'no_iniciado', '2026-02-01')],
        [c('c1', 'x', 'vigente', '2026-01-20')],
      )?.estado,
    ).toBe('no_iniciado');
  });
});

describe('HU-T08 · presentación del certificado (#70)', () => {
  it('RN-CER-01: el documento va parcialmente oculto', async () => {
    const { documentoOculto } = await import('./certificado.js');
    expect(documentoOculto('45392423')).toBe('*****423');
    expect(documentoOculto('AB1')).toBe('***');
    expect(documentoOculto('X1234567890')).not.toContain('1234567890');
  });

  it('P-103: textos de la campana, recortados a 120 caracteres', async () => {
    const { tituloCertificadoEmitido, tituloCertificadoPorVencer } =
      await import('./certificado.js');
    expect(tituloCertificadoEmitido('Uso correcto de EPP')).toBe(
      'Ya tienes tu certificado de Uso correcto de EPP',
    );
    expect(tituloCertificadoPorVencer('SST', dia('2026-12-05'))).toBe(
      'Tu certificado de SST vence el 05/12/2026. Ya puedes hacer la recertificación.',
    );
    expect(tituloCertificadoPorVencer('x'.repeat(200), dia('2026-12-05'))).toHaveLength(120);
  });

  it('P-97: el revocado no se descarga', async () => {
    const { esDescargable, ETIQUETA_ESTADO_CERTIFICADO } = await import('./certificado.js');
    expect(esDescargable('revocado')).toBe(false);
    expect(esDescargable('vencido')).toBe(true);
    expect(ETIQUETA_ESTADO_CERTIFICADO.por_vencer).toBe('Por vencer');
  });

  it('P-103: el hash firma código, documento, curso, nota, emisión y vencimiento', async () => {
    const { textoHashVerificacion } = await import('./certificado.js');
    expect(
      textoHashVerificacion({
        codigo: 'FS-SST-2026-7KQ2M9XA',
        documento: 'dni:45392423',
        curso_id: 'c1',
        nota: 14,
        emitido_en: dia('2026-12-10'),
        vence_en: dia('2027-12-10'),
      }),
    ).toBe('FS-SST-2026-7KQ2M9XA|dni:45392423|c1|14.0|2026-12-10|2027-12-10');
  });

  it('RN-CER-04: el job diario corre a las 00:05 de Lima (05:05 UTC)', async () => {
    const { siguienteCorridaDiaria } = await import('./certificado.js');
    expect(siguienteCorridaDiaria(new Date('2026-12-13T04:00:00Z')).toISOString()).toBe(
      '2026-12-13T05:05:00.000Z',
    );
    expect(siguienteCorridaDiaria(new Date('2026-12-13T05:05:00Z')).toISOString()).toBe(
      '2026-12-14T05:05:00.000Z',
    );
  });
});
