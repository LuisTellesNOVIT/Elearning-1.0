import { describe, expect, it } from 'vitest';
import {
  avisaMuchasPreguntas,
  claveCategoria,
  disparadorQueCrea,
  ENCUESTA_INICIAL,
  enlaceWhatsapp,
  MENSAJES_ENCUESTA,
  nombreCorto,
  pasoDelEnvio,
  satisfaccionSobre5,
  tasaDeRespuesta,
  textoNps,
  textoWhatsappEncuesta,
  transicionEnvioEncuesta,
  validarEnvio,
  validarNombreCategoria,
  validarPreguntas,
} from '../index.js';

const CATEGORIAS = new Set(['c1', 'c2']);
const pregunta = (o: Record<string, unknown> = {}) => ({
  texto: '¿Qué tan claro fue el curso?',
  tipo_respuesta: 'estrellas',
  categoria_id: 'c1',
  ...o,
});

describe('RN-ENC-01 · pregunta con texto, tipo y categoría', () => {
  it('CP-ENC-01: sin categoría responde «Elige la categoría de evaluación de la pregunta.»', () => {
    const r = validarPreguntas([pregunta({ categoria_id: null })], CATEGORIAS);
    expect(r.errores).toEqual([
      {
        campo: 'preguntas.0.categoria_id',
        regla: 'RN-ENC-01',
        mensaje: MENSAJES_ENCUESTA.categoria,
      },
    ]);
    expect(MENSAJES_ENCUESTA.categoria).toBe('Elige la categoría de evaluación de la pregunta.');
  });

  it('RN-ENC-01: una categoría de otra empresa cuenta como sin categoría', () => {
    expect(validarPreguntas([pregunta({ categoria_id: 'otra' })], CATEGORIAS).errores).toHaveLength(
      1,
    );
  });

  it('RN-ENC-01: texto de 10 a 200 caracteres y tipo estrellas, caritas o NPS', () => {
    const r = validarPreguntas(
      [
        pregunta({ texto: 'Muy corto' }),
        pregunta({ texto: 'x'.repeat(201) }),
        pregunta({ tipo_respuesta: 'si_no' }),
      ],
      CATEGORIAS,
    );
    expect(r.errores.map((e) => e.campo)).toEqual([
      'preguntas.0.texto',
      'preguntas.1.texto',
      'preguntas.2.tipo_respuesta',
    ]);
    const ok = validarPreguntas(
      [pregunta({ texto: `  ${'a'.repeat(10)}  `, categoria_id: 'C2' })],
      CATEGORIAS,
    );
    expect(ok.errores).toEqual([]);
    expect(ok.preguntas).toEqual([
      { texto: 'a'.repeat(10), tipo_respuesta: 'estrellas', categoria_id: 'c2' },
    ]);
  });
});

describe('RN-ENC-03 · de 1 a 10 preguntas', () => {
  it('CP-ENC-10: con 0 y con 11 responde 422; con 7 y con 10 se guarda', () => {
    const conN = (n: number) =>
      validarPreguntas(
        Array.from({ length: n }, () => pregunta()),
        CATEGORIAS,
      );
    expect(conN(0).errores).toEqual([
      {
        campo: 'preguntas',
        regla: 'RN-ENC-03',
        mensaje: 'La encuesta debe tener de 1 a 10 preguntas.',
      },
    ]);
    expect(conN(11).errores.map((e) => e.campo)).toEqual(['preguntas']);
    expect(conN(7).errores).toEqual([]);
    expect(conN(10).errores).toEqual([]);
  });

  it('CP-ENC-10: la UI avisa desde la pregunta 7', () => {
    expect(avisaMuchasPreguntas(6)).toBe(false);
    expect(avisaMuchasPreguntas(7)).toBe(true);
    expect(MENSAJES_ENCUESTA.muchas(7)).toBe(
      'Tienes 7 preguntas. Se recomiendan 6 como máximo: con más, menos trabajadores terminan la encuesta.',
    );
  });
});

describe('RN-ENC-04 y RN-ENC-07 · disparadores, canales y recordatorio', () => {
  it('acepta uno o varios disparadores y canales y el recordatorio a 2, 3 o 5 días o ninguno', () => {
    const r = validarEnvio({
      disparadores: ['al_emitir_certificado', 'al_aprobar_examen'],
      canales: ['whatsapp', 'correo'],
      recordatorio_dias: 5,
    });
    expect(r.errores).toEqual([]);
    expect(r.disparadores).toEqual(['al_aprobar_examen', 'al_emitir_certificado']);
    expect(r.canales).toEqual(['correo', 'whatsapp']);
    expect(
      validarEnvio({
        disparadores: ['al_terminar_curso'],
        canales: ['correo'],
        recordatorio_dias: null,
      }).errores,
    ).toEqual([]);
  });

  it('rechaza listas vacías, valores desconocidos y otros días', () => {
    const r = validarEnvio({ disparadores: [], canales: ['sms'], recordatorio_dias: 4 });
    expect(r.errores.map((e) => [e.campo, e.mensaje])).toEqual([
      ['disparadores', 'Elige al menos un disparador.'],
      ['canales', 'Elige al menos un canal.'],
      ['recordatorio_dias', 'El recordatorio es a los 2, 3 o 5 días, o ninguno.'],
    ]);
  });
});

describe('RN-ENC-02 · categorías', () => {
  it('CP-ENC-02: «Seguridad» es válida; menos de 2 o más de 50 caracteres no', () => {
    expect(validarNombreCategoria('  Seguridad ')).toEqual({ ok: true, valor: 'Seguridad' });
    expect(validarNombreCategoria('S').ok).toBe(false);
    expect(validarNombreCategoria('x'.repeat(51)).ok).toBe(false);
  });

  it('CP-ENC-14: «instructor» y «Instructor» son la misma categoría, sin tildes', () => {
    expect(claveCategoria('instructor')).toBe(claveCategoria('Instructor'));
    expect(claveCategoria('Aplicación  en el trabajo')).toBe('aplicacion en el trabajo');
  });

  it('P-115: la encuesta inicial trae las 5 categorías, 4 de estrellas y la NPS', () => {
    expect(ENCUESTA_INICIAL.categorias.map((c) => c.nombre)).toEqual([
      'Contenido',
      'Instructor',
      'Plataforma',
      'Aplicación en el trabajo',
      'Satisfacción general',
    ]);
    expect(ENCUESTA_INICIAL.categorias.filter((c) => c.tipo === 'nps')).toHaveLength(1);
    expect(ENCUESTA_INICIAL).toMatchObject({
      disparadores: ['al_aprobar_examen'],
      canales: ['correo'],
      recordatorio_dias: 3,
      vigencia_enlace_dias: 15,
    });
  });
});

describe('RN-ENC-05 · un solo envío por trabajador y curso', () => {
  const activa = {
    activa: true,
    disparadores: ['al_aprobar_examen', 'al_emitir_certificado'] as const,
  };

  it('CP-ENC-03: al aprobar y emitir el certificado, el primer disparador activo crea el envío', () => {
    expect(disparadorQueCrea(['al_aprobar_examen', 'al_emitir_certificado'], activa, false)).toBe(
      'al_aprobar_examen',
    );
    expect(disparadorQueCrea(['al_emitir_certificado'], activa, true)).toBeNull();
  });

  it('CP-ENC-11: cada empresa crea el envío con su único disparador', () => {
    const eventos = ['al_aprobar_examen', 'al_emitir_certificado'] as const;
    expect(
      disparadorQueCrea(eventos, { activa: true, disparadores: ['al_emitir_certificado'] }, false),
    ).toBe('al_emitir_certificado');
    expect(
      disparadorQueCrea(eventos, { activa: true, disparadores: ['al_terminar_curso'] }, false),
    ).toBeNull();
    expect(
      disparadorQueCrea(
        ['al_terminar_curso'],
        { activa: true, disparadores: ['al_terminar_curso'] },
        false,
      ),
    ).toBe('al_terminar_curso');
  });

  it('CP-ENC-16: una encuesta inactiva o inexistente no crea envíos', () => {
    expect(
      disparadorQueCrea(['al_aprobar_examen'], { ...activa, activa: false }, false),
    ).toBeNull();
    expect(disparadorQueCrea(['al_aprobar_examen'], null, false)).toBeNull();
  });
});

describe('08 · envio_encuesta.estado', () => {
  it('admite las transiciones de 08 y P-114; otra responde 409 TRANSICION_INVALIDA', () => {
    expect(transicionEnvioEncuesta('programado', 'enviado').ok).toBe(true);
    expect(transicionEnvioEncuesta('programado', 'respondido').ok).toBe(true);
    expect(transicionEnvioEncuesta('programado', 'vencido').ok).toBe(true);
    expect(transicionEnvioEncuesta('enviado', 'abierto').ok).toBe(true);
    expect(transicionEnvioEncuesta('abierto', 'respondido').ok).toBe(true);
    for (const [de, a] of [
      ['programado', 'abierto'],
      ['respondido', 'vencido'],
      ['vencido', 'enviado'],
      ['abierto', 'enviado'],
    ] as const) {
      expect(transicionEnvioEncuesta(de, a)).toEqual({
        ok: false,
        error: {
          regla: '08',
          codigo: 'TRANSICION_INVALIDA',
          mensaje: MENSAJES_ENCUESTA.transicion,
        },
      });
    }
  });
});

describe('RN-ENC-07 · recordatorio único y vencimiento (JOB)', () => {
  const DIA = 86_400_000;
  // 13 dic 2026, 10:00 de Lima (15:00 UTC).
  const t0 = new Date('2026-12-13T15:00:00Z');
  const enDias = (n: number) => new Date(t0.getTime() + n * DIA);
  // De 21:00 a 07:00 de Lima (02:00 a 12:00 UTC) espera a las 07:00.
  const apertura = (d: Date) => {
    const h = d.getUTCHours();
    if (h >= 2 && h < 12)
      return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 12));
    return d;
  };
  const enviado = {
    estado: 'enviado' as const,
    enviado_en: t0,
    recordado_en: null,
    expira_en: enDias(15),
  };

  it('CP-ENC-06: con recordatorio a 3 días recuerda a los 3 días y ninguno más', () => {
    expect(pasoDelEnvio(enviado, 3, enDias(1), apertura)).toEqual({
      accion: 'esperar',
      hasta: enDias(3),
    });
    expect(pasoDelEnvio(enviado, 3, enDias(3), apertura)).toEqual({ accion: 'recordar' });
    const recordado = { ...enviado, recordado_en: enDias(3) };
    expect(pasoDelEnvio(recordado, 3, enDias(6), apertura)).toEqual({
      accion: 'esperar',
      hasta: enDias(15),
    });
  });

  it('RN-NOT-02: el envío y el recordatorio de noche esperan a las 07:00', () => {
    const noche = new Date('2026-12-14T03:00:00Z'); // 22:00 de Lima
    const programado = {
      estado: 'programado' as const,
      enviado_en: null,
      recordado_en: null,
      expira_en: enDias(15),
    };
    expect(pasoDelEnvio(programado, 3, noche, apertura)).toEqual({
      accion: 'esperar',
      hasta: new Date('2026-12-14T12:00:00Z'),
    });
    expect(pasoDelEnvio(programado, 3, t0, apertura)).toEqual({ accion: 'enviar' });
  });

  it('08: a los 15 días vence; respondido o vencido no hacen nada; sin recordatorio espera el vencimiento', () => {
    expect(pasoDelEnvio(enviado, 3, enDias(15), apertura)).toEqual({ accion: 'vencer' });
    expect(pasoDelEnvio({ ...enviado, estado: 'respondido' }, 3, enDias(3), apertura)).toEqual({
      accion: 'nada',
    });
    expect(pasoDelEnvio(enviado, null, enDias(3), apertura)).toEqual({
      accion: 'esperar',
      hasta: enDias(15),
    });
  });
});

describe('RN-ENC-11 · comentarios y «Enviar por WhatsApp»', () => {
  it('CP-ENC-13: el comentario se firma «Juan Q.»', () => {
    expect(nombreCorto('Juan Carlos', 'Quispe')).toBe('Juan Q.');
    expect(nombreCorto('Ángela', 'ñahui')).toBe('Ángela Ñ.');
  });

  it('CP-ENC-17: el texto lleva solo NPS, satisfacción y tasa, con la empresa, sin enlaces', () => {
    const texto = textoWhatsappEncuesta({
      empresa: 'Empresa Andina S.A.C.',
      periodo: 'hasta el 13 dic 2026',
      nps: 72,
      satisfaccion: 4.5,
      tasa: 73,
    });
    expect(texto).toContain('📊 NPS +72 · Satisfacción 4.5/5 · 73 % de respuesta');
    expect(texto).toContain('Empresa Andina S.A.C.');
    expect(texto.endsWith('Pídeme el informe completo en PDF.')).toBe(true);
    expect(texto).not.toMatch(/https?:|novit\.pe/);
    expect(enlaceWhatsapp('a b')).toBe('https://wa.me/?text=a%20b');
  });

  it('satisfacción sobre 5, tasa de respuesta y NPS con signo', () => {
    expect(
      satisfaccionSobre5([
        { tipo_respuesta: 'estrellas', valor: 5 },
        { tipo_respuesta: 'estrellas', valor: 4 },
        { tipo_respuesta: 'nps', valor: 9 },
      ]),
    ).toBe(4.5);
    expect(satisfaccionSobre5([])).toBeNull();
    expect(tasaDeRespuesta(25, 34)).toBe(74);
    expect(tasaDeRespuesta(0, 0)).toBeNull();
    expect([textoNps(30), textoNps(-10), textoNps(0), textoNps(null)]).toEqual([
      '+30',
      '−10',
      '0',
      '—',
    ]);
  });
});
