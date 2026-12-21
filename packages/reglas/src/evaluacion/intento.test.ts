import { describe, expect, it } from 'vitest';
import { estadoVisible, puedeRendirDesde } from '../matricula/matricula.js';
import {
  apruebaCon,
  calificarIntento,
  esRespuestaCorrecta,
  estadoTrasCalificar,
  idsSorteados,
  intentoVencido,
  intentosRestantes,
  leerSorteo,
  mensajeEspera,
  MENSAJES_INTENTO,
  notaDeIntento,
  type PreguntaDelBanco,
  type PreguntaSorteada,
  sortearPreguntas,
  transicionIntento,
  validarInicioIntento,
  validarMotivo,
  venceIntento,
} from './intento.js';

const HORA = 3_600_000;

function pregunta(n: number, tipo: PreguntaDelBanco['tipo'] = 'unica'): PreguntaDelBanco {
  const letras = tipo === 'verdadero_falso' ? ['A', 'B'] : ['A', 'B', 'C', 'D'];
  return {
    id: `p${n}`,
    tipo,
    enunciado: `Pregunta ${n}`,
    retroalimentacion: `Retro ${n}`,
    alternativas: letras.map((l, i) => ({
      id: `p${n}${l}`,
      letra: l,
      texto: `Alternativa ${l}`,
      es_correcta: tipo === 'multiple' ? l !== 'C' : i === 0,
    })),
  };
}

const banco = Array.from({ length: 32 }, (_, i) => pregunta(i + 1));

/** Generador determinista para las pruebas. */
function semilla(n: number): () => number {
  let x = n;
  return () => {
    x = (x * 1103515245 + 12345) % 2147483648;
    return x / 2147483648;
  };
}

describe('Rendir la evaluación final (HU-T06, #66)', () => {
  it('CP-EVA-01 · RN-EVA-02: cada intento sortea 10 de 32 y el conjunto u orden difiere', () => {
    const uno = sortearPreguntas(banco, 10, semilla(1));
    const dos = sortearPreguntas(banco, 10, semilla(2));
    expect(uno).toHaveLength(10);
    expect(dos).toHaveLength(10);
    expect(new Set(uno.map((p) => p.pregunta_id)).size).toBe(10);
    expect(uno.map((p) => p.pregunta_id)).not.toEqual(dos.map((p) => p.pregunta_id));
  });

  it('CP-EVA-17 · RN-EVA-02 (P-188): banco de 60 y sorteo de 20, los 3 intentos no repiten', () => {
    const banco60 = Array.from({ length: 60 }, (_, i) => pregunta(i + 1));
    for (let s = 1; s <= 25; s += 1) {
      const azar = semilla(s);
      const anteriores: string[][] = [];
      for (let k = 0; k < 3; k += 1) {
        anteriores.push(sortearPreguntas(banco60, 20, azar, anteriores).map((p) => p.pregunta_id));
      }
      expect(anteriores.every((ids) => ids.length === 20)).toBe(true);
      expect(new Set(anteriores.flat()).size).toBe(60);
    }
  });

  it('CP-EVA-18 · RN-EVA-02 (P-188): banco de 25 y sorteo de 20, completa con las vistas hace más tiempo', () => {
    const banco25 = Array.from({ length: 25 }, (_, i) => pregunta(i + 1));
    for (let s = 1; s <= 25; s += 1) {
      const azar = semilla(s);
      const uno = sortearPreguntas(banco25, 20, azar).map((p) => p.pregunta_id);
      const noVistas = banco25.map((p) => p.id).filter((id) => !uno.includes(id));
      const dos = sortearPreguntas(banco25, 20, azar, [uno]).map((p) => p.pregunta_id);
      expect(dos).toHaveLength(20);
      expect(new Set(dos).size).toBe(20);
      // Las 5 no vistas más 15 de las vistas en el intento 1.
      expect(dos.filter((id) => noVistas.includes(id)).sort()).toEqual([...noVistas].sort());
      expect(dos.filter((id) => uno.includes(id))).toHaveLength(15);
      // Intento 3: primero las 5 que salieron solo en el intento 1 (vistas hace más tiempo).
      const soloEnUno = uno.filter((id) => !dos.includes(id));
      expect(soloEnUno).toHaveLength(5);
      const tres = sortearPreguntas(banco25, 20, azar, [uno, dos]).map((p) => p.pregunta_id);
      expect(tres).toHaveLength(20);
      expect(soloEnUno.every((id) => tres.includes(id))).toBe(true);
    }
  });

  it('RN-EVA-02 (P-188): un intento anterior con el formato viejo (solo ids) también cuenta', () => {
    expect(idsSorteados([{ pregunta_id: 'p1', alternativas: ['x'] }, 'p2', 3, null])).toEqual([
      'p1',
      'p2',
    ]);
    expect(idsSorteados(null)).toEqual([]);
    const ids = sortearPreguntas(banco, 10, semilla(4), [idsSorteados(['p1', 'p2'])]).map(
      (p) => p.pregunta_id,
    );
    expect(ids).not.toContain('p1');
    expect(ids).not.toContain('p2');
  });

  it('RN-EVA-02: baraja las alternativas salvo en verdadero o falso', () => {
    const vf = pregunta(99, 'verdadero_falso');
    for (let s = 1; s <= 20; s += 1) {
      const [p] = sortearPreguntas([vf], 1, semilla(s));
      expect(p?.alternativas.map((a) => a.letra)).toEqual(['A', 'B']);
    }
    const ordenes = new Set(
      Array.from({ length: 20 }, (_, s) =>
        sortearPreguntas([pregunta(1)], 1, semilla(s + 1))[0]
          ?.alternativas.map((a) => a.letra)
          .join(''),
      ),
    );
    expect(ordenes.size).toBeGreaterThan(1);
  });

  it('RN-BAN-06: lo sorteado guarda texto, alternativas y correctas', () => {
    const [p] = sortearPreguntas([pregunta(7)], 1, semilla(3));
    expect(p).toMatchObject({
      pregunta_id: 'p7',
      enunciado: 'Pregunta 7',
      retroalimentacion: 'Retro 7',
    });
    expect(p?.alternativas.filter((a) => a.es_correcta).map((a) => a.id)).toEqual(['p7A']);
    expect(leerSorteo(JSON.parse(JSON.stringify([p])))).toEqual([p]);
    // Los intentos anteriores (semilla de #164) solo guardaban ids: se completan desde el banco.
    expect(leerSorteo([{ pregunta_id: 'p1', alternativas: ['p1A', 'p1B'] }])).toBeNull();
    expect(leerSorteo([])).toEqual([]);
  });

  it('CP-EVA-02 · RN-EVA-03: 7 de 10 correctas dan 14.0 y aprueba con 14', () => {
    expect(notaDeIntento(7, 10)).toBe(14);
    expect(apruebaCon(14, 14)).toBe(true);
    expect(apruebaCon(13.9, 14)).toBe(false);
  });

  it('RN-EVA-03: redondea a 1 decimal con la media hacia arriba', () => {
    expect(notaDeIntento(1, 3)).toBe(6.7); // 6.666…
    expect(notaDeIntento(2, 3)).toBe(13.3); // 13.333…
    expect(notaDeIntento(1, 8)).toBe(2.5); // 2.5 exacto
    expect(notaDeIntento(1, 16)).toBe(1.3); // 1.25 → 1.3 (media hacia arriba)
    expect(notaDeIntento(3, 16)).toBe(3.8); // 3.75 → 3.8
    expect(notaDeIntento(0, 10)).toBe(0);
    expect(notaDeIntento(10, 10)).toBe(20);
    expect(notaDeIntento(0, 0)).toBe(0);
  });

  it('CP-EVA-03 · RN-EVA-03: la múltiple con correctas A, B, D y marcadas A y B es incorrecta', () => {
    const p = sortearPreguntas([pregunta(1, 'multiple')], 1, semilla(5))[0] as PreguntaSorteada;
    expect(esRespuestaCorrecta(p, ['p1A', 'p1B'])).toBe(false);
    expect(esRespuestaCorrecta(p, ['p1A', 'p1B', 'p1D', 'p1C'])).toBe(false);
    expect(esRespuestaCorrecta(p, ['p1D', 'p1A', 'p1B'])).toBe(true);
    expect(esRespuestaCorrecta(p, [])).toBe(false);
  });

  it('CP-EVA-07 · RN-EVA-06: las preguntas sin responder cuentan como incorrectas', () => {
    const sorteadas = sortearPreguntas(banco, 10, semilla(9));
    const respuestas = new Map(
      sorteadas
        .slice(0, 6)
        .map((p) => [p.pregunta_id, [p.alternativas.find((a) => a.es_correcta)?.id ?? '']]),
    );
    const c = calificarIntento(sorteadas, respuestas);
    expect(c).toMatchObject({ correctas: 6, total: 10, nota: 12 });
    expect(c.detalle.filter((d) => !d.correcta)).toHaveLength(4);
  });

  it('RN-EVA-06: vence con el tiempo límite o a las 24 horas, con 30 s de margen', () => {
    const inicio = new Date('2026-12-14T15:00:00Z');
    expect(venceIntento(inicio, 15).toISOString()).toBe('2026-12-14T15:15:00.000Z');
    expect(venceIntento(inicio, null).toISOString()).toBe('2026-12-15T15:00:00.000Z');
    expect(intentoVencido(inicio, 15, new Date('2026-12-14T15:15:20Z'))).toBe(false);
    expect(intentoVencido(inicio, 15, new Date('2026-12-14T15:15:31Z'))).toBe(true);
    expect(intentoVencido(inicio, null, new Date('2026-12-15T15:00:31Z'))).toBe(true);
  });

  it('CP-EVA-04 · RN-EVA-05: espera 24 horas con el mensaje en hora de Lima', () => {
    const enviado = new Date('2026-12-14T15:30:00Z'); // 10:30 en Lima
    const r = validarInicioIntento({
      estado: 'completado',
      intentos: [{ estado: 'enviado', nota: 10, iniciado_en: enviado, enviado_en: enviado }],
      ahora: new Date(enviado.getTime() + 2 * HORA),
      evaluacion: { cantidad_sorteo: 10, espera_horas: 24, intentos_max: 3 },
      preguntasVigentes: 32,
    });
    expect(r).toEqual({
      ok: false,
      error: {
        regla: 'RN-EVA-05',
        codigo: 'CONFLICTO',
        mensaje: 'Podrás volver a intentarlo el 15/12/2026 a las 10:30.',
      },
    });
    expect(mensajeEspera(new Date('2026-12-15T04:05:00Z'))).toBe(
      'Podrás volver a intentarlo el 14/12/2026 a las 23:05.',
    );
  });

  it('CP-PRO-03 · RN-PRO-05: sin avance 100 % responde 409 con su mensaje', () => {
    for (const estado of ['no_iniciado', 'en_curso'] as const) {
      const r = validarInicioIntento({
        estado,
        intentos: [],
        ahora: new Date(),
        evaluacion: { cantidad_sorteo: 10, espera_horas: 24, intentos_max: 3 },
        preguntasVigentes: 32,
      });
      expect(r.ok ? null : r.error).toEqual({
        regla: 'RN-PRO-05',
        codigo: 'CONFLICTO',
        mensaje: 'Completa todas las lecciones para rendir la evaluación.',
      });
    }
  });

  it('RN-EVA-07: un solo intento en curso; aprobado, agotado y sin evaluación responden 409', () => {
    const ahora = new Date();
    const ev = { cantidad_sorteo: 10, espera_horas: 24, intentos_max: 3 };
    const base = { ahora, evaluacion: ev, preguntasVigentes: 32 };
    const abierto = {
      estado: 'en_curso' as const,
      nota: null,
      iniciado_en: ahora,
      enviado_en: null,
    };
    const mensaje = (r: ReturnType<typeof validarInicioIntento>) => (r.ok ? null : r.error.mensaje);
    expect(
      mensaje(validarInicioIntento({ ...base, estado: 'completado', intentos: [abierto] })),
    ).toBe(MENSAJES_INTENTO.enCurso);
    expect(mensaje(validarInicioIntento({ ...base, estado: 'aprobado', intentos: [] }))).toBe(
      MENSAJES_INTENTO.aprobado,
    );
    expect(mensaje(validarInicioIntento({ ...base, estado: 'desaprobado', intentos: [] }))).toBe(
      MENSAJES_INTENTO.agotados,
    );
    expect(
      mensaje(
        validarInicioIntento({ ...base, estado: 'completado', intentos: [], evaluacion: null }),
      ),
    ).toBe(MENSAJES_INTENTO.sinEvaluacion);
    expect(
      mensaje(
        validarInicioIntento({ ...base, estado: 'completado', intentos: [], preguntasVigentes: 9 }),
      ),
    ).toBe(MENSAJES_INTENTO.bancoInsuficiente);
    expect(validarInicioIntento({ ...base, estado: 'completado', intentos: [] })).toEqual({
      ok: true,
      valor: { nro: 1 },
    });
  });

  it('CP-EVA-14 · RN-EVA-05: tras un anulado rinde sin esperar y el anulado no cuenta', () => {
    const t = new Date('2026-12-14T15:00:00Z');
    const intentos = [
      { estado: 'enviado' as const, nota: 8, iniciado_en: t, enviado_en: t },
      {
        estado: 'anulado' as const,
        nota: null,
        iniciado_en: new Date(t.getTime() + HORA),
        enviado_en: new Date(t.getTime() + 2 * HORA),
      },
    ];
    const r = validarInicioIntento({
      estado: 'completado',
      intentos,
      ahora: new Date(t.getTime() + 3 * HORA),
      evaluacion: { cantidad_sorteo: 10, espera_horas: 24, intentos_max: 3 },
      preguntasVigentes: 32,
    });
    expect(r).toEqual({ ok: true, valor: { nro: 2 } });
  });

  it('CP-EVA-16 · RN-EVA-05: el intento extra no espera 24 horas y es el cuarto', () => {
    const t = new Date('2026-12-14T15:00:00Z');
    const intentos = [1, 2, 3].map((k) => ({
      estado: 'enviado' as const,
      nota: 8,
      iniciado_en: new Date(t.getTime() + k * HORA),
      enviado_en: new Date(t.getTime() + k * HORA),
    }));
    // Tras el extra, la matrícula vuelve a completado (08) y le queda 1 intento.
    const r = validarInicioIntento({
      estado: 'completado',
      intentos,
      ahora: new Date(t.getTime() + 4 * HORA),
      evaluacion: { cantidad_sorteo: 10, espera_horas: 24, intentos_max: 3 },
      preguntasVigentes: 32,
    });
    expect(r).toEqual({ ok: true, valor: { nro: 4 } });
    expect(intentosRestantes('completado', 3)).toBe(1);
    expect(intentosRestantes('completado', 1)).toBe(2);
    expect(intentosRestantes('desaprobado', 3)).toBe(0);
    expect(puedeRendirDesde(intentos, 24, 3)).toBeNull();
    // Desaprobado con intentos: «Desaprobado» sin fecha de espera.
    expect(estadoVisible({ estado: 'completado', nota_minima: 14 }, intentos)).toEqual({
      estado: 'desaprobado',
      puede_rendir_desde: null,
    });
  });

  it('CP-EVA-05 · 08: tres desaprobados pasan a desaprobado; aprobar pasa a aprobado', () => {
    expect(estadoTrasCalificar('completado', false, 1)).toBeNull();
    expect(estadoTrasCalificar('completado', false, 3)).toBe('desaprobado');
    expect(estadoTrasCalificar('completado', false, 4)).toBe('desaprobado');
    expect(estadoTrasCalificar('completado', true, 3)).toBe('aprobado');
    expect(estadoTrasCalificar('aprobado', true, 2)).toBeNull();
  });

  it('08: el intento solo sale de en_curso; otra transición es TRANSICION_INVALIDA', () => {
    expect(transicionIntento('en_curso', 'enviado').ok).toBe(true);
    expect(transicionIntento('en_curso', 'expirado').ok).toBe(true);
    expect(transicionIntento('en_curso', 'anulado').ok).toBe(true);
    for (const de of ['enviado', 'expirado', 'anulado'] as const) {
      const r = transicionIntento(de, 'anulado');
      expect(r.ok ? null : r.error.codigo).toBe('TRANSICION_INVALIDA');
    }
  });

  it('RN-EVA-10: el motivo es obligatorio y de hasta 500 caracteres', () => {
    expect(validarMotivo('  ')).toMatchObject({
      ok: false,
      error: { mensaje: MENSAJES_INTENTO.motivo },
    });
    expect(validarMotivo(undefined).ok).toBe(false);
    expect(validarMotivo('x'.repeat(501))).toMatchObject({
      ok: false,
      error: { mensaje: MENSAJES_INTENTO.motivoLargo },
    });
    expect(validarMotivo(' Se cortó la luz en la planta ')).toEqual({
      ok: true,
      valor: 'Se cortó la luz en la planta',
    });
  });
});
