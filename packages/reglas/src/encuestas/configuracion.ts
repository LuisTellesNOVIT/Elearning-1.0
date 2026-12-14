/**
 * Configuración de la encuesta de satisfacción (HU-A11 #82): preguntas con categoría obligatoria
 * (RN-ENC-01), categorías (RN-ENC-02), cantidad de preguntas (RN-ENC-03), disparadores (RN-ENC-04),
 * canales y recordatorio (RN-ENC-07), y la encuesta inicial de cada empresa (P-115, #214).
 */
import { type ErrorDeRegla, exito, fallo, type Resultado } from '../resultado.js';
import type { TipoRespuesta } from './resultados.js';

export const TIPOS_RESPUESTA: readonly TipoRespuesta[] = ['estrellas', 'caritas', 'nps'];

export const DISPARADORES_ENCUESTA = [
  'al_terminar_curso',
  'al_aprobar_examen',
  'al_emitir_certificado',
] as const;
export type DisparadorEncuesta = (typeof DISPARADORES_ENCUESTA)[number];

export const CANALES_ENCUESTA = ['correo', 'whatsapp'] as const;
export type CanalEncuesta = (typeof CANALES_ENCUESTA)[number];

/** RN-ENC-07: a los 2, 3 o 5 días, o sin recordatorio (null). */
export const DIAS_RECORDATORIO: readonly number[] = [2, 3, 5];

export const LIMITES_ENCUESTA = {
  textoMin: 10,
  textoMax: 200,
  preguntasMin: 1,
  preguntasMax: 10,
  /** RN-ENC-03: se recomiendan 6 como máximo; la UI avisa desde la 7. */
  preguntasRecomendadas: 6,
  categoriaMin: 2,
  categoriaMax: 50,
  /** RN-ENC-06: el enlace vence a los 15 días. */
  vigenciaDias: 15,
} as const;

export const MENSAJES_ENCUESTA = {
  /** RN-ENC-01 (422). */
  categoria: 'Elige la categoría de evaluación de la pregunta.',
  texto: 'La pregunta debe tener de 10 a 200 caracteres.',
  tipo: 'Elige cómo responde el trabajador: estrellas, caritas o 0 a 10.',
  /** RN-ENC-03 (422). */
  cantidad: 'La encuesta debe tener de 1 a 10 preguntas.',
  /** RN-ENC-04. */
  disparadores: 'Elige al menos un disparador.',
  canales: 'Elige al menos un canal.',
  /** RN-ENC-07. */
  recordatorio: 'El recordatorio es a los 2, 3 o 5 días, o ninguno.',
  /** RN-ENC-02. */
  categoriaLargo: 'La categoría debe tener de 2 a 50 caracteres.',
  categoriaRepetida: (nombre: string) => `Ya existe la categoría «${nombre}».`,
  categoriaEnUso:
    'La categoría tiene preguntas asignadas: cámbialas de categoría antes de eliminarla.',
  /** 08 · envio_encuesta.estado. */
  transicion: 'El envío de la encuesta no puede pasar a ese estado.',
  /** RN-ENC-03 (UI): aviso desde la pregunta 7. */
  muchas: (n: number) =>
    `Tienes ${n} preguntas. Se recomiendan 6 como máximo: con más, menos trabajadores terminan la encuesta.`,
} as const;

export interface PreguntaPropuesta {
  texto: unknown;
  tipo_respuesta: unknown;
  categoria_id: unknown;
}

export interface PreguntaValida {
  texto: string;
  tipo_respuesta: TipoRespuesta;
  categoria_id: string;
}

export interface ErrorCampo {
  campo: string;
  regla: string;
  mensaje: string;
}

/** Espacios internos repetidos y los de los lados no cuentan. */
export const limpiarTexto = (texto: string): string => texto.replace(/\s+/g, ' ').trim();

/**
 * RN-ENC-01 y RN-ENC-03: de 1 a 10 preguntas, cada una con texto de 10 a 200 caracteres, tipo de
 * respuesta y una categoría de la empresa (`categorias`). Devuelve todos los errores por campo.
 */
export function validarPreguntas(
  preguntas: readonly PreguntaPropuesta[],
  categorias: ReadonlySet<string>,
): { preguntas: PreguntaValida[]; errores: ErrorCampo[] } {
  const errores: ErrorCampo[] = [];
  if (
    preguntas.length < LIMITES_ENCUESTA.preguntasMin ||
    preguntas.length > LIMITES_ENCUESTA.preguntasMax
  ) {
    errores.push({ campo: 'preguntas', regla: 'RN-ENC-03', mensaje: MENSAJES_ENCUESTA.cantidad });
  }
  const validas: PreguntaValida[] = [];
  preguntas.forEach((p, i) => {
    const texto = typeof p.texto === 'string' ? limpiarTexto(p.texto) : '';
    if (texto.length < LIMITES_ENCUESTA.textoMin || texto.length > LIMITES_ENCUESTA.textoMax) {
      errores.push({
        campo: `preguntas.${i}.texto`,
        regla: 'RN-ENC-01',
        mensaje: MENSAJES_ENCUESTA.texto,
      });
    }
    const tipo = TIPOS_RESPUESTA.find((t) => t === p.tipo_respuesta);
    if (tipo === undefined) {
      errores.push({
        campo: `preguntas.${i}.tipo_respuesta`,
        regla: 'RN-ENC-01',
        mensaje: MENSAJES_ENCUESTA.tipo,
      });
    }
    const categoria =
      typeof p.categoria_id === 'string' ? p.categoria_id.trim().toLowerCase() : null;
    if (categoria === null || !categorias.has(categoria)) {
      errores.push({
        campo: `preguntas.${i}.categoria_id`,
        regla: 'RN-ENC-01',
        mensaje: MENSAJES_ENCUESTA.categoria,
      });
    }
    if (tipo !== undefined && categoria !== null) {
      validas.push({ texto, tipo_respuesta: tipo, categoria_id: categoria });
    }
  });
  return { preguntas: validas, errores };
}

export interface EnvioPropuesto {
  disparadores: readonly unknown[];
  canales: readonly unknown[];
  recordatorio_dias: unknown;
}

/** RN-ENC-04 y RN-ENC-07: uno o varios disparadores, uno o varios canales, 2/3/5 días o ninguno. */
export function validarEnvio(e: EnvioPropuesto): {
  disparadores: DisparadorEncuesta[];
  canales: CanalEncuesta[];
  recordatorio_dias: number | null;
  errores: ErrorCampo[];
} {
  const errores: ErrorCampo[] = [];
  const disparadores = DISPARADORES_ENCUESTA.filter((d) => e.disparadores.includes(d));
  if (disparadores.length === 0 || e.disparadores.some((d) => !disparadores.includes(d as never))) {
    errores.push({
      campo: 'disparadores',
      regla: 'RN-ENC-04',
      mensaje: MENSAJES_ENCUESTA.disparadores,
    });
  }
  const canales = CANALES_ENCUESTA.filter((c) => e.canales.includes(c));
  if (canales.length === 0 || e.canales.some((c) => !canales.includes(c as never))) {
    errores.push({ campo: 'canales', regla: 'RN-ENC-04', mensaje: MENSAJES_ENCUESTA.canales });
  }
  const dias = e.recordatorio_dias;
  const valido = dias === null || (typeof dias === 'number' && DIAS_RECORDATORIO.includes(dias));
  if (!valido) {
    errores.push({
      campo: 'recordatorio_dias',
      regla: 'RN-ENC-07',
      mensaje: MENSAJES_ENCUESTA.recordatorio,
    });
  }
  return {
    disparadores,
    canales,
    recordatorio_dias: valido ? (dias as number | null) : null,
    errores,
  };
}

/** RN-ENC-02: de 2 a 50 caracteres (422). La unicidad por empresa la asegura la base (409). */
export function validarNombreCategoria(nombre: unknown): Resultado<string> {
  const limpio = typeof nombre === 'string' ? limpiarTexto(nombre) : '';
  if (
    limpio.length < LIMITES_ENCUESTA.categoriaMin ||
    limpio.length > LIMITES_ENCUESTA.categoriaMax
  ) {
    return fallo({
      regla: 'RN-ENC-02',
      codigo: 'VALIDACION',
      mensaje: MENSAJES_ENCUESTA.categoriaLargo,
    });
  }
  return exito(limpio);
}

/** «Instructor» e «instructor» o «Aplicación» y «aplicacion» son la misma categoría (RN-ENC-02). */
export const claveCategoria = (nombre: string): string =>
  limpiarTexto(nombre).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** RN-ENC-02 (409): ya existe. */
export const errorCategoriaRepetida = (nombre: string): ErrorDeRegla => ({
  regla: 'RN-ENC-02',
  codigo: 'CONFLICTO',
  mensaje: MENSAJES_ENCUESTA.categoriaRepetida(nombre),
});

/** RN-ENC-02 (409): la usa una pregunta de cualquier versión (P-115, #214). */
export const ERROR_CATEGORIA_EN_USO: ErrorDeRegla = {
  regla: 'RN-ENC-02',
  codigo: 'CONFLICTO',
  mensaje: MENSAJES_ENCUESTA.categoriaEnUso,
};

/** RN-ENC-03 (UI): avisa desde la pregunta 7, sin impedir guardar. */
export const avisaMuchasPreguntas = (n: number): boolean =>
  n > LIMITES_ENCUESTA.preguntasRecomendadas;

/**
 * RN-ENC-01 (P-115, #214): encuesta inicial de toda empresa, inactiva hasta que el admin la active:
 * las 5 categorías semilla con una pregunta sugerida cada una (4 con estrellas y la NPS), al aprobar
 * el examen, por correo, recordatorio a los 3 días y enlace de 15 días. Son las de la semilla de
 * Empresa Andina (packages/db, datos-etapa-3.ts).
 */
export const ENCUESTA_INICIAL = {
  nombre: 'Encuesta de satisfacción',
  disparadores: ['al_aprobar_examen'] as DisparadorEncuesta[],
  canales: ['correo'] as CanalEncuesta[],
  recordatorio_dias: 3,
  vigencia_enlace_dias: LIMITES_ENCUESTA.vigenciaDias,
  categorias: [
    {
      nombre: 'Contenido',
      pregunta: '¿Qué tan claro y útil fue el contenido del curso?',
      tipo: 'estrellas',
    },
    {
      nombre: 'Instructor',
      pregunta: '¿Cómo calificas la calidad de los videos y explicaciones?',
      tipo: 'estrellas',
    },
    { nombre: 'Plataforma', pregunta: '¿Qué tan fácil fue usar la plataforma?', tipo: 'estrellas' },
    {
      nombre: 'Aplicación en el trabajo',
      pregunta: '¿Podrás aplicar lo aprendido en tu trabajo diario?',
      tipo: 'estrellas',
    },
    {
      nombre: 'Satisfacción general',
      pregunta: '¿Recomendarías este curso a un compañero?',
      tipo: 'nps',
    },
  ] as readonly { nombre: string; pregunta: string; tipo: TipoRespuesta }[],
} as const;
