import { describe, expect, it } from 'vitest';
import type { PreguntaSorteada } from '../evaluacion/intento.js';
import {
  cifrasDeRepasos,
  CONFIG_REPASO_INICIAL,
  type ConfigRepaso,
  configRepasoVigente,
  cursoConRepaso,
  leerRespuestasRepaso,
  MENSAJES_REPASO,
  preguntasMasFalladas,
  repasoQueToca,
  type RepasoParaResultados,
  transicionRepaso,
  validarConfigRepaso,
  validarRespuestaRepaso,
  venceRepaso,
} from './repasos.js';

const inicial = (): ConfigRepaso => ({
  ...CONFIG_REPASO_INICIAL,
  dias: [7, 30, 90],
  curso_ids: [],
});
const dia = (iso: string) => new Date(`${iso}T00:00:00Z`);

const pregunta = (id: string, tipo: PreguntaSorteada['tipo'] = 'unica'): PreguntaSorteada => ({
  pregunta_id: id,
  tipo,
  enunciado: `Pregunta ${id}`,
  retroalimentacion: `Porque ${id}`,
  alternativas: ['A', 'B', 'C'].map((letra, i) => ({
    id: `${id}-${letra}`,
    letra: letra as 'A',
    texto: letra,
    es_correcta: i === 0,
  })),
});

describe('RN-RPS-01 · configuración vigente', () => {
  it('empieza con 7, 30 y 90 días, 3 preguntas, todos los cursos, 7 días de plazo y correo', () => {
    expect(configRepasoVigente(null, undefined)).toEqual({
      activo: true,
      dias: [7, 30, 90],
      preguntas: 3,
      alcance: 'todos',
      curso_ids: [],
      plazo_dias: 7,
      avisar_correo: true,
    });
  });

  it('manda la de la empresa y luego la de la aseguradora', () => {
    const empresa = { ...inicial(), preguntas: 1 };
    const aseguradora = { ...inicial(), preguntas: 5 };
    expect(configRepasoVigente(empresa, aseguradora).preguntas).toBe(1);
    expect(configRepasoVigente(null, aseguradora).preguntas).toBe(5);
  });
});

describe('RN-RPS-02 · validación', () => {
  it('ordena los días y quita los cursos que no se usan', () => {
    const r = validarConfigRepaso({ ...inicial(), dias: [90, 7], curso_ids: ['x'] });
    expect(r).toMatchObject({ ok: true, valor: { dias: [7, 90], curso_ids: [] } });
  });

  it.each([
    ['dias', { dias: [] }, MENSAJES_REPASO.dias],
    ['dias', { dias: [1, 2, 3, 4, 5, 6] }, MENSAJES_REPASO.dias],
    ['dias', { dias: [0] }, MENSAJES_REPASO.dias],
    ['dias', { dias: [366] }, MENSAJES_REPASO.dias],
    ['dias', { dias: [7, 7] }, MENSAJES_REPASO.diasRepetidos],
    ['preguntas', { preguntas: 4 }, MENSAJES_REPASO.preguntas],
    ['plazo_dias', { plazo_dias: 10 }, MENSAJES_REPASO.plazo],
    ['curso_ids', { alcance: 'elegidos' as const }, MENSAJES_REPASO.cursos],
  ])('%s inválido: %o', (campo, cambio, mensaje) => {
    expect(validarConfigRepaso({ ...inicial(), ...cambio })).toEqual({
      ok: false,
      errores: [{ campo, mensaje }],
    });
  });

  it('el alcance decide los cursos y desactivado no hay ninguno', () => {
    const curso = { id: 'a', alto_riesgo: false };
    expect(cursoConRepaso(inicial(), curso)).toBe(true);
    expect(cursoConRepaso({ ...inicial(), activo: false }, curso)).toBe(false);
    expect(cursoConRepaso({ ...inicial(), alcance: 'alto_riesgo' }, curso)).toBe(false);
    expect(
      cursoConRepaso({ ...inicial(), alcance: 'alto_riesgo' }, { ...curso, alto_riesgo: true }),
    ).toBe(true);
    const elegidos = { ...inicial(), alcance: 'elegidos' as const, curso_ids: ['a'] };
    expect(cursoConRepaso(elegidos, curso)).toBe(true);
    expect(cursoConRepaso(elegidos, { ...curso, id: 'b' })).toBe(false);
  });
});

describe('RN-RPS-03 y RN-RPS-04 · cuándo toca y cuándo vence', () => {
  const aprobado = dia('2026-12-01');
  it.each([
    ['2026-12-07', null],
    ['2026-12-08', 7],
    // La tarea no corrió el día 7: se recupera dos días.
    ['2026-12-10', 7],
    ['2026-12-11', null],
    ['2026-12-31', 30],
    ['2027-03-01', 90],
    ['2027-06-01', null],
  ])('aprobó el 1 de diciembre; el %s toca %s', (hoy, toca) => {
    expect(repasoQueToca([7, 30, 90], aprobado, dia(hoy))).toBe(toca);
  });

  it('con días seguidos sale uno por día, el más reciente', () => {
    expect(repasoQueToca([1, 2, 3], aprobado, dia('2026-12-04'))).toBe(3);
  });

  it('vence al terminar el último día del plazo en Lima', () => {
    expect(venceRepaso(dia('2026-12-08'), 7).toISOString()).toBe('2026-12-16T04:59:59.000Z');
  });
});

describe('RN-RPS-05 · responder', () => {
  const preguntas = [pregunta('p1'), pregunta('p2', 'multiple')];
  it.each([
    ['p9', ['p1-A'], 'VALIDACION', MENSAJES_REPASO.preguntaAjena],
    ['p1', [], 'VALIDACION', MENSAJES_REPASO.sinMarcar],
    ['p1', ['p2-A'], 'VALIDACION', MENSAJES_REPASO.alternativaAjena],
    ['p1', ['p1-A', 'p1-B'], 'VALIDACION', MENSAJES_REPASO.unaSola],
  ])('%s con %o: %s', (id, marcadas, codigo, mensaje) => {
    expect(validarRespuestaRepaso(preguntas, [], id, marcadas)).toMatchObject({
      ok: false,
      error: { codigo, mensaje },
    });
  });

  it('no se responde dos veces; la de varias acepta varias', () => {
    expect(
      validarRespuestaRepaso(preguntas, [{ pregunta_id: 'p1' }], 'p1', ['p1-A']),
    ).toMatchObject({ ok: false, error: { codigo: 'CONFLICTO' } });
    expect(validarRespuestaRepaso(preguntas, [], 'p2', ['p2-A', 'p2-B']).ok).toBe(true);
  });

  it('08: respondido y no respondido son finales', () => {
    expect(transicionRepaso('pendiente', 'respondido').ok).toBe(true);
    expect(transicionRepaso('respondido', 'no_respondido')).toMatchObject({
      error: { codigo: 'TRANSICION_INVALIDA' },
    });
  });
});

describe('RN-RPS-07 · resultados', () => {
  const r = (id: string, correcta: boolean) => ({ pregunta_id: id, marcadas: [], correcta });
  const lista: RepasoParaResultados[] = [
    {
      curso_id: 'c1',
      estado: 'respondido',
      preguntas: [pregunta('p1'), pregunta('p2')],
      respuestas: [r('p1', false), r('p2', true)],
    },
    {
      curso_id: 'c1',
      estado: 'pendiente',
      preguntas: [pregunta('p1'), pregunta('p2')],
      respuestas: [r('p1', false)],
    },
    { curso_id: 'c1', estado: 'no_respondido', preguntas: [pregunta('p1')], respuestas: [] },
  ];

  it('cuenta estados y aciertos', () => {
    expect(cifrasDeRepasos(lista)).toEqual({
      enviados: 3,
      respondidos: 1,
      pendientes: 1,
      no_respondidos: 1,
      aciertos_pct: 33,
    });
    expect(cifrasDeRepasos([]).aciertos_pct).toBeNull();
  });

  it('lista solo las preguntas con fallas, de más a menos', () => {
    expect(preguntasMasFalladas(lista)).toEqual([
      {
        pregunta_id: 'p1',
        curso_id: 'c1',
        enunciado: 'Pregunta p1',
        explicacion: 'Porque p1',
        respuestas: 2,
        fallas: 2,
      },
    ]);
  });

  it('ignora respuestas guardadas con otra forma', () => {
    expect(leerRespuestasRepaso([{ pregunta_id: 'a' }, null, r('b', true)])).toEqual([
      r('b', true),
    ]);
    expect(leerRespuestasRepaso(null)).toEqual([]);
  });
});
