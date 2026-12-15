import { describe, expect, it } from 'vitest';
import {
  estadoParaResponder,
  MENSAJES_RESPUESTA,
  type PreguntaPorResponder,
  validarRespuesta,
} from '../index.js';

const PREGUNTAS: PreguntaPorResponder[] = [
  { id: 'e', tipo_respuesta: 'estrellas' },
  { id: 'c', tipo_respuesta: 'caritas' },
  { id: 'n', tipo_respuesta: 'nps' },
];
const respuestas = (e: unknown, c: unknown, n?: unknown) => [
  { pregunta_id: 'e', valor: e },
  { pregunta_id: 'c', valor: c },
  ...(n === undefined ? [] : [{ pregunta_id: 'n', valor: n }]),
];
const mensajes = (r: ReturnType<typeof validarRespuesta>) =>
  r.ok ? [] : r.errores.map((e) => `${e.campo}: ${e.mensaje}`);

describe('RN-ENC-08 · rangos y preguntas obligatorias (CP-ENC-19)', () => {
  it('CP-ENC-19: estrellas 6, caritas 0 y NPS 11 fallan con el mensaje de cada tipo', () => {
    expect(mensajes(validarRespuesta(PREGUNTAS, { respuestas: respuestas(6, 0, 11) }))).toEqual([
      `respuestas.0.valor: ${MENSAJES_RESPUESTA.rango.estrellas}`,
      `respuestas.1.valor: ${MENSAJES_RESPUESTA.rango.caritas}`,
      `respuestas.2.valor: ${MENSAJES_RESPUESTA.rango.nps}`,
    ]);
  });

  it('CP-ENC-19: sin la pregunta NPS responde «Responde todas las preguntas.»', () => {
    expect(mensajes(validarRespuesta(PREGUNTAS, { respuestas: respuestas(5, 3) }))).toEqual([
      `respuestas: ${MENSAJES_RESPUESTA.faltan}`,
    ]);
    expect(mensajes(validarRespuesta(PREGUNTAS, {}))).toEqual([
      `respuestas: ${MENSAJES_RESPUESTA.faltan}`,
    ]);
  });

  it('CP-ENC-19: un comentario de 1,001 caracteres falla y uno de 1,000 se guarda', () => {
    const largo = validarRespuesta(PREGUNTAS, {
      respuestas: respuestas(5, 3, 10),
      comentario: 'a'.repeat(1001),
    });
    expect(mensajes(largo)).toEqual([`comentario: ${MENSAJES_RESPUESTA.comentario}`]);
    const justo = validarRespuesta(PREGUNTAS, {
      respuestas: respuestas(5, 3, 10),
      comentario: 'ñ'.repeat(1000),
    });
    expect(justo.ok && justo.valor.comentario?.length).toBe(1000);
  });

  it('RN-ENC-08: los extremos de cada escala son válidos y quedan en el orden de la encuesta', () => {
    for (const [e, c, n] of [
      [1, 1, 0],
      [5, 3, 10],
    ]) {
      const r = validarRespuesta(PREGUNTAS, {
        respuestas: [...respuestas(e, c, n)].reverse(),
        comentario: '   ',
      });
      expect(r).toEqual({
        ok: true,
        valor: {
          items: [
            { pregunta_id: 'e', valor: e },
            { pregunta_id: 'c', valor: c },
            { pregunta_id: 'n', valor: n },
          ],
          comentario: null,
        },
      });
    }
  });

  it('RN-ENC-08: decimales, textos, preguntas ajenas o repetidas no valen', () => {
    expect(mensajes(validarRespuesta(PREGUNTAS, { respuestas: respuestas(4.5, '2', 7) }))).toEqual([
      `respuestas.0.valor: ${MENSAJES_RESPUESTA.rango.estrellas}`,
      `respuestas.1.valor: ${MENSAJES_RESPUESTA.rango.caritas}`,
    ]);
    expect(
      mensajes(
        validarRespuesta(PREGUNTAS, {
          respuestas: [...respuestas(5, 3, 10), { pregunta_id: 'otra', valor: 1 }],
        }),
      ),
    ).toEqual([`respuestas.3.pregunta_id: ${MENSAJES_RESPUESTA.ajena}`]);
    expect(
      mensajes(
        validarRespuesta(PREGUNTAS, {
          respuestas: [...respuestas(5, 3, 10), { pregunta_id: 'e', valor: 1 }],
        }),
      ),
    ).toEqual([`respuestas.3.pregunta_id: ${MENSAJES_RESPUESTA.ajena}`]);
  });
});

describe('RN-ENC-06 · un enlace sirve para una sola respuesta y vence (CP-ENC-04, CP-ENC-05)', () => {
  const ahora = new Date('2026-12-14T15:00:00Z');
  const manana = new Date('2026-12-15T15:00:00Z');

  it('pendiente mientras esté programado, enviado o abierto y vigente', () => {
    for (const estado of ['programado', 'enviado', 'abierto'] as const) {
      expect(estadoParaResponder({ estado, expira_en: manana }, ahora)).toBe('pendiente');
    }
  });

  it('CP-ENC-04: respondido → «ya fue respondida»; CP-ENC-05: vencido o con el plazo cumplido', () => {
    expect(estadoParaResponder({ estado: 'respondido', expira_en: manana }, ahora)).toBe(
      'respondida',
    );
    expect(estadoParaResponder({ estado: 'vencido', expira_en: manana }, ahora)).toBe('vencida');
    expect(estadoParaResponder({ estado: 'abierto', expira_en: ahora }, ahora)).toBe('por_vencer');
  });
});
