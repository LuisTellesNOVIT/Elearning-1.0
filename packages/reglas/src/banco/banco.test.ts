import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  avisoSorteo,
  ESTADOS_IMPORTACION,
  transicionImportacion,
  type EntradaPregunta,
  type FilaBanco,
  MENSAJES_BANCO,
  motivoFila,
  validarFilaBanco,
  validarPregunta,
} from './banco.js';

const reglas = readFileSync(
  resolve(
    import.meta.dirname,
    '../../../../docs/especificacion/especificacion/06-reglas-de-negocio-y-validacion.md',
  ),
  'utf8',
);

const base: EntradaPregunta = {
  tipo: 'unica',
  dificultad: 'media',
  enunciado: '¿Qué significa LOTO?',
  retroalimentacion: 'Bloqueo y etiquetado.',
  alternativas: [
    { texto: 'Bloqueo y etiquetado', es_correcta: true },
    { texto: 'Lote de trabajo', es_correcta: false },
    { texto: 'Lista de tareas', es_correcta: false },
  ],
};

const errores = (e: EntradaPregunta) => {
  const r = validarPregunta(e);
  return r.ok ? [] : r.errores.map((x) => `${x.campo}|${x.regla}|${x.mensaje}`);
};

describe('RN-BAN-03 · mensajes de la regla', () => {
  it('los mensajes citados existen tal cual en 06-reglas', () => {
    for (const m of [
      MENSAJES_BANCO.marcaCorrecta,
      MENSAJES_BANCO.marcaDosCorrectas,
      MENSAJES_BANCO.repetida,
      MENSAJES_BANCO.noEsPlantilla,
    ]) {
      expect(reglas).toContain(m);
    }
  });

  it('CP-BAN-01: opción múltiple con una sola correcta → «Marca al menos 2 respuestas correctas.»', () => {
    expect(
      errores({
        ...base,
        tipo: 'multiple',
        alternativas: [
          { texto: 'A', es_correcta: true },
          { texto: 'B', es_correcta: false },
          { texto: 'C', es_correcta: false },
          { texto: 'D', es_correcta: false },
        ],
      }),
    ).toEqual(['alternativas|RN-BAN-03|Marca al menos 2 respuestas correctas.']);
  });

  it('opción única sin correcta y con dos correctas', () => {
    const alts = (n: number) => ['A', 'B', 'C'].map((texto, i) => ({ texto, es_correcta: i < n }));
    expect(errores({ ...base, alternativas: alts(0) })).toEqual([
      'alternativas|RN-BAN-03|Marca la respuesta correcta.',
    ]);
    expect(errores({ ...base, alternativas: alts(2) })).toEqual([
      'alternativas|RN-BAN-03|Marca solo una respuesta correcta.',
    ]);
  });

  it('3 a 4 alternativas en única y múltiple', () => {
    expect(errores({ ...base, alternativas: base.alternativas?.slice(0, 2) })).toEqual([
      'alternativas|RN-BAN-03|Usa de 3 a 4 alternativas.',
    ]);
    const cinco = [...(base.alternativas ?? []), { texto: 'D' }, { texto: 'E' }];
    expect(errores({ ...base, alternativas: cinco })).toEqual([
      'alternativas|RN-BAN-03|Usa de 3 a 4 alternativas.',
    ]);
  });

  it('verdadero/falso: 2 alternativas fijas y 1 correcta; los textos se fijan', () => {
    const r = validarPregunta({
      ...base,
      tipo: 'verdadero_falso',
      alternativas: [{ texto: 'Sí', es_correcta: false }, { es_correcta: true }],
    });
    expect(r.ok && r.pregunta.alternativas).toEqual([
      { letra: 'A', texto: 'Verdadero', es_correcta: false },
      { letra: 'B', texto: 'Falso', es_correcta: true },
    ]);
    expect(errores({ ...base, tipo: 'verdadero_falso' })).toEqual([
      'alternativas|RN-BAN-03|Verdadero/Falso lleva solo las alternativas Verdadero y Falso.',
    ]);
    expect(
      errores({ ...base, tipo: 'verdadero_falso', alternativas: [{}, { es_correcta: false }] }),
    ).toEqual(['alternativas|RN-BAN-03|Marca la respuesta correcta.']);
  });
});

describe('RN-BAN-02 · largos (CP-BAN-11)', () => {
  const texto = (n: number) => 'x'.repeat(n);
  it('enunciado de 9 y 501 no pasan; 10 y 500 sí', () => {
    expect(errores({ ...base, enunciado: texto(9) })).toEqual([
      'enunciado|RN-BAN-02|El enunciado debe tener de 10 a 500 caracteres.',
    ]);
    expect(errores({ ...base, enunciado: texto(501) })).toHaveLength(1);
    expect(errores({ ...base, enunciado: texto(10) })).toEqual([]);
    expect(errores({ ...base, enunciado: texto(500) })).toEqual([]);
  });

  it('alternativa vacía y de 251 no pasan; 1 y 250 sí', () => {
    const con = (t: string) => [
      { texto: t, es_correcta: true },
      { texto: 'B', es_correcta: false },
      { texto: 'C', es_correcta: false },
    ];
    expect(errores({ ...base, alternativas: con('') })).toEqual([
      'alternativas.0.texto|RN-BAN-02|Cada alternativa debe tener de 1 a 250 caracteres.',
    ]);
    expect(errores({ ...base, alternativas: con(texto(251)) })).toHaveLength(1);
    expect(errores({ ...base, alternativas: con('A') })).toEqual([]);
    expect(errores({ ...base, alternativas: con(texto(250)) })).toEqual([]);
  });

  it('retroalimentación hasta 500; vacía queda nula', () => {
    expect(errores({ ...base, retroalimentacion: texto(501) })).toEqual([
      'retroalimentacion|RN-BAN-02|La retroalimentación admite hasta 500 caracteres.',
    ]);
    const r = validarPregunta({ ...base, retroalimentacion: '  ' });
    expect(r.ok && r.pregunta.retroalimentacion).toBeNull();
    expect(errores({ ...base, retroalimentacion: texto(500) })).toEqual([]);
  });
});

describe('RN-BAN-04 · dificultad obligatoria (CP-BAN-12)', () => {
  it('sin dificultad y «extrema» no pasan; fácil, media y difícil sí', () => {
    expect(errores({ ...base, dificultad: null })).toEqual([
      'dificultad|RN-BAN-04|Elige la dificultad: fácil, media o difícil.',
    ]);
    expect(errores({ ...base, dificultad: 'extrema' })).toHaveLength(1);
    for (const d of ['facil', 'media', 'dificil']) {
      expect(errores({ ...base, dificultad: d })).toEqual([]);
    }
  });
});

describe('RN-BAN-07 · aviso del sorteo (CP-BAN-03)', () => {
  it('banco suficiente e insuficiente', () => {
    expect(avisoSorteo(5, 7)).toEqual({
      suficiente: true,
      mensaje: 'Cada intento sortea 5 de estas 7 preguntas',
    });
    expect(avisoSorteo(10, 7)).toEqual({
      suficiente: false,
      mensaje: 'La evaluación sortea 10 preguntas, pero el banco solo tiene 7.',
    });
    expect(reglas).toContain('La evaluación sortea 10 preguntas, pero el banco solo tiene 7.');
    expect(avisoSorteo(null, 7)).toBeNull();
  });
});

describe('RN-BAN-10 · validación por fila', () => {
  const fila = (f: Partial<FilaBanco>): FilaBanco => ({
    tipo: 'Opción única',
    dificultad: 'Fácil',
    enunciado: '¿Cuándo debes inspeccionar tu casco?',
    alternativa_a: 'Solo cuando se cae',
    alternativa_b: 'Antes de cada uso',
    alternativa_c: 'Una vez al mes',
    alternativa_d: '',
    respuesta_correcta: 'B',
    retroalimentacion: '',
    ...f,
  });
  const motivo = (f: Partial<FilaBanco>) => {
    const r = validarFilaBanco(fila(f));
    return r.ok ? '' : motivoFila(r.errores);
  };

  it('fila válida de cada tipo, con los textos de la plantilla', () => {
    const r = validarFilaBanco(fila({}));
    expect(r.ok && r.pregunta).toMatchObject({
      tipo: 'unica',
      dificultad: 'facil',
      alternativas: [
        { letra: 'A', es_correcta: false },
        { letra: 'B', es_correcta: true },
        { letra: 'C', es_correcta: false },
      ],
    });
    const m = validarFilaBanco(
      fila({
        tipo: 'Opción múltiple',
        dificultad: 'Media',
        alternativa_d: 'D',
        respuesta_correcta: 'a, c,D',
      }),
    );
    expect(
      m.ok && m.pregunta.alternativas.filter((a) => a.es_correcta).map((a) => a.letra),
    ).toEqual(['A', 'C', 'D']);
    const vf = validarFilaBanco(
      fila({
        tipo: 'Verdadero/Falso',
        dificultad: 'Difícil',
        alternativa_a: 'Verdadero',
        alternativa_b: 'Falso',
        alternativa_c: '',
        respuesta_correcta: 'B',
      }),
    );
    expect(vf.ok && vf.pregunta.alternativas.map((a) => a.texto)).toEqual(['Verdadero', 'Falso']);
  });

  it('CP-BAN-05: sin respuesta correcta → «falta la respuesta correcta (columna H)»', () => {
    expect(motivo({ respuesta_correcta: '' })).toBe('falta la respuesta correcta (columna H)');
  });

  it('CP-BAN-05: tipo «Abierta» → columna A', () => {
    expect(motivo({ tipo: 'Abierta' })).toBe('el tipo no está en la lista (columna A)');
  });

  it('dificultad, enunciado, alternativas, letras y retroalimentación con su columna', () => {
    expect(motivo({ dificultad: 'Extrema' })).toBe('la dificultad no está en la lista (columna B)');
    expect(motivo({ enunciado: '' })).toBe('falta el enunciado (columna C)');
    expect(motivo({ alternativa_c: '' })).toBe('faltan alternativas: usa de 3 a 4 (columna F)');
    expect(motivo({ alternativa_b: '', alternativa_d: 'D', respuesta_correcta: 'A' })).toBe(
      'deja las alternativas seguidas, sin celdas vacías entre ellas (columna E)',
    );
    expect(motivo({ respuesta_correcta: 'D' })).toBe(
      'la respuesta correcta usa una letra sin alternativa (columna H)',
    );
    expect(motivo({ respuesta_correcta: 'A,B' })).toBe('marca una sola letra (columna H)');
    expect(motivo({ tipo: 'Opción múltiple', respuesta_correcta: 'A' })).toBe(
      'opción múltiple necesita al menos 2 letras (columna H)',
    );
    expect(motivo({ retroalimentacion: 'x'.repeat(501) })).toBe(
      'la retroalimentación admite hasta 500 caracteres (columna I)',
    );
    expect(
      motivo({
        tipo: 'Verdadero/Falso',
        alternativa_a: 'Sí',
        alternativa_b: 'Falso',
        respuesta_correcta: 'A',
      }),
    ).toBe(
      'en Verdadero/Falso, A es Verdadero y B es Falso (columna D) · en Verdadero/Falso deja vacías C y D (columna F)',
    );
  });
});

describe('08 · máquina de estados de la importación de banco', () => {
  it('solo validando → lista | fallida y lista → importada | cancelada', () => {
    const permitidas = ESTADOS_IMPORTACION.flatMap((de) =>
      ESTADOS_IMPORTACION.filter((a) => transicionImportacion(de, a).ok).map((a) => `${de}>${a}`),
    );
    expect(permitidas).toEqual([
      'validando>lista',
      'validando>fallida',
      'lista>importada',
      'lista>cancelada',
    ]);
    const r = transicionImportacion('importada', 'cancelada');
    expect(r.ok ? null : r.error).toEqual({
      regla: '08',
      codigo: 'TRANSICION_INVALIDA',
      mensaje: 'La importación no puede pasar a ese estado.',
    });
  });
});
