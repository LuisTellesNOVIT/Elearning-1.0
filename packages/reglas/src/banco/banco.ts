/**
 * Banco de preguntas (HU-A04, #68): reglas RN-BAN-02 a RN-BAN-05, RN-BAN-07 y RN-BAN-10 como
 * funciones puras. Las usa la API (alta, edición e importación) y la web (formulario).
 *
 * Los mensajes que la regla no fija son los propuestos en P-88 (#169).
 */

import { exito, fallo, type Resultado } from '../resultado.js';

export const TIPOS_PREGUNTA = ['unica', 'multiple', 'verdadero_falso'] as const;
export type TipoPregunta = (typeof TIPOS_PREGUNTA)[number];

export const DIFICULTADES = ['facil', 'media', 'dificil'] as const;
export type DificultadPregunta = (typeof DIFICULTADES)[number];

export const LETRAS = ['A', 'B', 'C', 'D'] as const;
export type Letra = (typeof LETRAS)[number];

export const esTipoPregunta = (v: unknown): v is TipoPregunta =>
  typeof v === 'string' && (TIPOS_PREGUNTA as readonly string[]).includes(v);

export const esDificultad = (v: unknown): v is DificultadPregunta =>
  typeof v === 'string' && (DIFICULTADES as readonly string[]).includes(v);

/** Límites de RN-BAN-02, RN-BAN-03 y RN-BAN-08. */
export const LIMITES_BANCO = {
  enunciadoMinimo: 10,
  enunciadoMaximo: 500,
  alternativaMaxima: 250,
  retroalimentacionMaxima: 500,
  alternativasMinimas: 3,
  alternativasMaximas: 4,
  filasMaximas: 500,
  bytesMaximos: 5 * 1024 * 1024,
} as const;

/** Textos fijos de Verdadero/Falso (RN-BAN-03). */
export const TEXTOS_VERDADERO_FALSO = ['Verdadero', 'Falso'] as const;

export const MENSAJES_BANCO = {
  // RN-BAN-03 y RN-BAN-05: textos de la regla.
  marcaCorrecta: 'Marca la respuesta correcta.',
  marcaDosCorrectas: 'Marca al menos 2 respuestas correctas.',
  repetida: 'Esta pregunta ya existe en el banco.',
  // RN-BAN-08: texto de la regla.
  noEsPlantilla: 'El archivo no usa la plantilla oficial. Descárgala de nuevo.',
  // P-88 (#169): la regla no trae texto.
  enunciado: 'El enunciado debe tener de 10 a 500 caracteres.',
  alternativa: 'Cada alternativa debe tener de 1 a 250 caracteres.',
  retroalimentacion: 'La retroalimentación admite hasta 500 caracteres.',
  dificultad: 'Elige la dificultad: fácil, media o difícil.',
  tipo: 'Elige el tipo: opción única, opción múltiple o verdadero/falso.',
  cantidadAlternativas: 'Usa de 3 a 4 alternativas.',
  verdaderoFalso: 'Verdadero/Falso lleva solo las alternativas Verdadero y Falso.',
  unaSolaCorrecta: 'Marca solo una respuesta correcta.',
  demasiadasFilas: 'La plantilla admite hasta 500 preguntas por archivo.',
  sinFilas: 'La hoja Preguntas no tiene filas para importar.',
  archivoGrande: 'El archivo pasa de 5 MB.',
} as const;

export interface ErrorPregunta {
  campo: string;
  regla: string;
  mensaje: string;
}

export interface EntradaAlternativa {
  texto?: string | null;
  es_correcta?: boolean | null;
}

export interface EntradaPregunta {
  tipo?: string | null;
  dificultad?: string | null;
  enunciado?: string | null;
  retroalimentacion?: string | null;
  alternativas?: readonly EntradaAlternativa[] | null;
}

export interface AlternativaValidada {
  letra: Letra;
  texto: string;
  es_correcta: boolean;
}

export interface PreguntaValidada {
  tipo: TipoPregunta;
  dificultad: DificultadPregunta;
  enunciado: string;
  retroalimentacion: string | null;
  alternativas: AlternativaValidada[];
}

export type ValidacionPregunta =
  { ok: true; pregunta: PreguntaValidada } | { ok: false; errores: ErrorPregunta[] };

const limpiar = (texto: string | null | undefined): string => (texto ?? '').trim();

/**
 * RN-BAN-02 a RN-BAN-04: valida una pregunta del formulario o de la API. Devuelve todos los errores
 * por campo (`alternativas.N.texto` para el texto de una alternativa). En Verdadero/Falso los
 * textos son siempre «Verdadero» y «Falso» (P-88, punto 4).
 */
export function validarPregunta(entrada: EntradaPregunta): ValidacionPregunta {
  const errores: ErrorPregunta[] = [];
  const tipo = entrada.tipo;
  const dificultad = entrada.dificultad;
  if (!esTipoPregunta(tipo)) {
    errores.push({ campo: 'tipo', regla: 'RN-BAN-03', mensaje: MENSAJES_BANCO.tipo });
  }
  if (!esDificultad(dificultad)) {
    errores.push({ campo: 'dificultad', regla: 'RN-BAN-04', mensaje: MENSAJES_BANCO.dificultad });
  }
  const enunciado = limpiar(entrada.enunciado);
  if (
    enunciado.length < LIMITES_BANCO.enunciadoMinimo ||
    enunciado.length > LIMITES_BANCO.enunciadoMaximo
  ) {
    errores.push({ campo: 'enunciado', regla: 'RN-BAN-02', mensaje: MENSAJES_BANCO.enunciado });
  }
  const retro = limpiar(entrada.retroalimentacion);
  if (retro.length > LIMITES_BANCO.retroalimentacionMaxima) {
    errores.push({
      campo: 'retroalimentacion',
      regla: 'RN-BAN-02',
      mensaje: MENSAJES_BANCO.retroalimentacion,
    });
  }

  const entradas = entrada.alternativas ?? [];
  const alternativas: AlternativaValidada[] = [];
  if (esTipoPregunta(tipo)) {
    if (tipo === 'verdadero_falso') {
      if (entradas.length !== 2) {
        errores.push({
          campo: 'alternativas',
          regla: 'RN-BAN-03',
          mensaje: MENSAJES_BANCO.verdaderoFalso,
        });
      } else {
        entradas.forEach((a, i) => {
          alternativas.push({
            letra: LETRAS[i] ?? 'A',
            texto: TEXTOS_VERDADERO_FALSO[i] ?? '',
            es_correcta: a.es_correcta === true,
          });
        });
      }
    } else if (
      entradas.length < LIMITES_BANCO.alternativasMinimas ||
      entradas.length > LIMITES_BANCO.alternativasMaximas
    ) {
      errores.push({
        campo: 'alternativas',
        regla: 'RN-BAN-03',
        mensaje: MENSAJES_BANCO.cantidadAlternativas,
      });
    } else {
      entradas.forEach((a, i) => {
        const texto = limpiar(a.texto);
        if (texto.length < 1 || texto.length > LIMITES_BANCO.alternativaMaxima) {
          errores.push({
            campo: `alternativas.${i}.texto`,
            regla: 'RN-BAN-02',
            mensaje: MENSAJES_BANCO.alternativa,
          });
        }
        alternativas.push({ letra: LETRAS[i] ?? 'A', texto, es_correcta: a.es_correcta === true });
      });
    }
    if (alternativas.length > 0) {
      const correctas = alternativas.filter((a) => a.es_correcta).length;
      const error = errorDeCorrectas(tipo, correctas);
      if (error !== null)
        errores.push({ campo: 'alternativas', regla: 'RN-BAN-03', mensaje: error });
    }
  }

  if (errores.length > 0 || !esTipoPregunta(tipo) || !esDificultad(dificultad)) {
    return { ok: false, errores };
  }
  return {
    ok: true,
    pregunta: {
      tipo,
      dificultad,
      enunciado,
      retroalimentacion: retro === '' ? null : retro,
      alternativas,
    },
  };
}

/** RN-BAN-03: mensaje si las correctas no cuadran con el tipo; `null` si están bien. */
export function errorDeCorrectas(tipo: TipoPregunta, correctas: number): string | null {
  if (tipo === 'multiple') return correctas >= 2 ? null : MENSAJES_BANCO.marcaDosCorrectas;
  if (correctas === 0) return MENSAJES_BANCO.marcaCorrecta;
  return correctas === 1 ? null : MENSAJES_BANCO.unaSolaCorrecta;
}

// ── RN-BAN-07 · Aviso del sorteo ──────────────────────────────────────────────

export interface AvisoSorteo {
  /** `false`: el banco tiene menos preguntas de las que se sortean (no se puede publicar). */
  suficiente: boolean;
  mensaje: string;
}

/**
 * RN-BAN-07: «Cada intento sortea 5 de estas 7 preguntas» o la alerta «La evaluación sortea 10
 * preguntas, pero el banco solo tiene 7.». Sin evaluación configurada no hay aviso.
 */
export function avisoSorteo(cantidadSorteo: number | null, preguntas: number): AvisoSorteo | null {
  if (cantidadSorteo === null) return null;
  if (preguntas < cantidadSorteo) {
    return {
      suficiente: false,
      mensaje: `La evaluación sortea ${cantidadSorteo} preguntas, pero el banco solo tiene ${preguntas}.`,
    };
  }
  return {
    suficiente: true,
    mensaje: `Cada intento sortea ${cantidadSorteo} de estas ${preguntas} preguntas`,
  };
}

// ── RN-BAN-10 · Validación por fila de la importación ─────────────────────────

/** Encabezados exactos de la hoja Preguntas, columnas A a I (RN-BAN-08). */
export const COLUMNAS_PLANTILLA_BANCO = [
  'Tipo',
  'Dificultad',
  'Enunciado',
  'Alternativa A',
  'Alternativa B',
  'Alternativa C',
  'Alternativa D',
  'Respuesta correcta',
  'Retroalimentación',
] as const;

export const HOJAS_PLANTILLA_BANCO = {
  instrucciones: 'Instrucciones',
  preguntas: 'Preguntas',
  ejemplo: 'Ejemplo',
} as const;

/** Valores leídos de una fila, como texto (columnas A a I). */
export interface FilaBanco {
  tipo: string;
  dificultad: string;
  enunciado: string;
  alternativa_a: string;
  alternativa_b: string;
  alternativa_c: string;
  alternativa_d: string;
  respuesta_correcta: string;
  retroalimentacion: string;
}

export const CAMPOS_FILA_BANCO: readonly (keyof FilaBanco)[] = [
  'tipo',
  'dificultad',
  'enunciado',
  'alternativa_a',
  'alternativa_b',
  'alternativa_c',
  'alternativa_d',
  'respuesta_correcta',
  'retroalimentacion',
];

export type ColumnaPlantilla = 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G' | 'H' | 'I';

export interface ErrorFila {
  columna: ColumnaPlantilla;
  codigo: string;
  mensaje: string;
}

/** Motivos por fila de RN-BAN-10, en minúscula; la columna va al final (P-88, punto 2). */
export const MOTIVOS_FILA = {
  faltaTipo: 'falta el tipo',
  tipo: 'el tipo no está en la lista',
  faltaDificultad: 'falta la dificultad',
  dificultad: 'la dificultad no está en la lista',
  faltaEnunciado: 'falta el enunciado',
  enunciado: 'el enunciado debe tener de 10 a 500 caracteres',
  faltanAlternativas: 'faltan alternativas: usa de 3 a 4',
  hueco: 'deja las alternativas seguidas, sin celdas vacías entre ellas',
  alternativa: 'la alternativa debe tener hasta 250 caracteres',
  verdaderoFalso: 'en Verdadero/Falso, A es Verdadero y B es Falso',
  verdaderoFalsoVacias: 'en Verdadero/Falso deja vacías C y D',
  faltaRespuesta: 'falta la respuesta correcta',
  letraSinAlternativa: 'la respuesta correcta usa una letra sin alternativa',
  multipleDosLetras: 'opción múltiple necesita al menos 2 letras',
  unaLetra: 'marca una sola letra',
  retroalimentacion: 'la retroalimentación admite hasta 500 caracteres',
  repetidaEnArchivo: (fila: number) => `el enunciado se repite en la fila ${fila}`,
} as const;

const COLUMNAS_ALTERNATIVAS: readonly ColumnaPlantilla[] = ['D', 'E', 'F', 'G'];

/** Texto sin tildes, en minúscula y sin espacios, para comparar valores de las listas. */
const clave = (texto: string): string =>
  texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[\s_]+/g, '');

const TIPO_POR_TEXTO: Readonly<Record<string, TipoPregunta>> = {
  opcionunica: 'unica',
  unica: 'unica',
  opcionmultiple: 'multiple',
  multiple: 'multiple',
  'verdadero/falso': 'verdadero_falso',
  verdaderofalso: 'verdadero_falso',
  'v/f': 'verdadero_falso',
};

const DIFICULTAD_POR_TEXTO: Readonly<Record<string, DificultadPregunta>> = {
  facil: 'facil',
  media: 'media',
  dificil: 'dificil',
};

export type ValidacionFila =
  { ok: true; pregunta: PreguntaValidada } | { ok: false; errores: ErrorFila[] };

const error = (columna: ColumnaPlantilla, mensaje: string): ErrorFila => ({
  columna,
  codigo: 'RN-BAN-10',
  mensaje,
});

/**
 * RN-BAN-10: tipo y dificultad dentro de la lista, enunciado obligatorio, mínimo 3 alternativas
 * (salvo V/F), respuesta correcta con letras A–D separadas por coma que existan, múltiple con 2 o
 * más letras, única y V/F con 1. Cada error indica columna y motivo.
 */
export function validarFilaBanco(fila: FilaBanco): ValidacionFila {
  const errores: ErrorFila[] = [];
  const tipoTexto = fila.tipo.trim();
  const tipo = TIPO_POR_TEXTO[clave(tipoTexto)];
  if (tipoTexto === '') errores.push(error('A', MOTIVOS_FILA.faltaTipo));
  else if (tipo === undefined) errores.push(error('A', MOTIVOS_FILA.tipo));

  const dificultadTexto = fila.dificultad.trim();
  const dificultad = DIFICULTAD_POR_TEXTO[clave(dificultadTexto)];
  if (dificultadTexto === '') errores.push(error('B', MOTIVOS_FILA.faltaDificultad));
  else if (dificultad === undefined) errores.push(error('B', MOTIVOS_FILA.dificultad));

  const enunciado = fila.enunciado.trim();
  if (enunciado === '') errores.push(error('C', MOTIVOS_FILA.faltaEnunciado));
  else if (
    enunciado.length < LIMITES_BANCO.enunciadoMinimo ||
    enunciado.length > LIMITES_BANCO.enunciadoMaximo
  ) {
    errores.push(error('C', MOTIVOS_FILA.enunciado));
  }

  const textos = [
    fila.alternativa_a,
    fila.alternativa_b,
    fila.alternativa_c,
    fila.alternativa_d,
  ].map((t) => t.trim());
  let alternativas: AlternativaValidada[] = [];
  if (tipo === 'verdadero_falso') {
    const [a = '', b = '', c = '', d = ''] = textos;
    if (a !== '' && clave(a) !== 'verdadero') errores.push(error('D', MOTIVOS_FILA.verdaderoFalso));
    if (b !== '' && clave(b) !== 'falso') errores.push(error('E', MOTIVOS_FILA.verdaderoFalso));
    if (c !== '') errores.push(error('F', MOTIVOS_FILA.verdaderoFalsoVacias));
    if (d !== '') errores.push(error('G', MOTIVOS_FILA.verdaderoFalsoVacias));
    alternativas = TEXTOS_VERDADERO_FALSO.map((texto, i) => ({
      letra: LETRAS[i] ?? 'A',
      texto,
      es_correcta: false,
    }));
  } else {
    const ultima = textos.reduce((u, t, i) => (t === '' ? u : i), -1);
    const huecos = textos.slice(0, ultima + 1).findIndex((t) => t === '');
    if (huecos >= 0) {
      errores.push(error(COLUMNAS_ALTERNATIVAS[huecos] ?? 'D', MOTIVOS_FILA.hueco));
    } else if (ultima + 1 < LIMITES_BANCO.alternativasMinimas) {
      errores.push(
        error(COLUMNAS_ALTERNATIVAS[ultima + 1] ?? 'D', MOTIVOS_FILA.faltanAlternativas),
      );
    }
    textos.forEach((t, i) => {
      if (t.length > LIMITES_BANCO.alternativaMaxima) {
        errores.push(error(COLUMNAS_ALTERNATIVAS[i] ?? 'D', MOTIVOS_FILA.alternativa));
      }
    });
    alternativas = textos.flatMap((texto, i) =>
      texto === '' ? [] : [{ letra: LETRAS[i] ?? 'A', texto, es_correcta: false }],
    );
  }

  // Respuesta correcta: letras A–D separadas por coma (columna H).
  const respuesta = fila.respuesta_correcta.trim();
  const letras = [
    ...new Set(
      respuesta
        .split(/[,;\s]+/)
        .map((l) => l.trim().toUpperCase())
        .filter((l) => l !== ''),
    ),
  ];
  if (letras.length === 0) {
    errores.push(error('H', MOTIVOS_FILA.faltaRespuesta));
  } else if (letras.some((l) => !alternativas.some((a) => a.letra === l))) {
    errores.push(error('H', MOTIVOS_FILA.letraSinAlternativa));
  } else if (tipo === 'multiple' && letras.length < 2) {
    errores.push(error('H', MOTIVOS_FILA.multipleDosLetras));
  } else if (tipo !== undefined && tipo !== 'multiple' && letras.length > 1) {
    errores.push(error('H', MOTIVOS_FILA.unaLetra));
  }

  const retro = fila.retroalimentacion.trim();
  if (retro.length > LIMITES_BANCO.retroalimentacionMaxima) {
    errores.push(error('I', MOTIVOS_FILA.retroalimentacion));
  }

  if (errores.length > 0 || tipo === undefined || dificultad === undefined) {
    return { ok: false, errores };
  }
  return {
    ok: true,
    pregunta: {
      tipo,
      dificultad,
      enunciado,
      retroalimentacion: retro === '' ? null : retro,
      alternativas: alternativas.map((a) => ({ ...a, es_correcta: letras.includes(a.letra) })),
    },
  };
}

/** Motivo legible de una fila: «falta la respuesta correcta (columna H)» (P-88, punto 2). */
export function motivoFila(errores: readonly Pick<ErrorFila, 'columna' | 'mensaje'>[]): string {
  return errores.map((e) => `${e.mensaje} (columna ${e.columna})`).join(' · ');
}

/** Texto de la lista desplegable de la plantilla para cada tipo y dificultad. */
export const TEXTO_TIPO: Readonly<Record<TipoPregunta, string>> = {
  unica: 'Opción única',
  multiple: 'Opción múltiple',
  verdadero_falso: 'Verdadero/Falso',
};

export const TEXTO_DIFICULTAD: Readonly<Record<DificultadPregunta, string>> = {
  facil: 'Fácil',
  media: 'Media',
  dificil: 'Difícil',
};

// ── 08 · Máquina de estados de la importación de banco ────────────────────────

export const ESTADOS_IMPORTACION = [
  'validando',
  'lista',
  'importada',
  'fallida',
  'cancelada',
] as const;
export type EstadoImportacion = (typeof ESTADOS_IMPORTACION)[number];

/** Transiciones de `importacion_banco.estado` (08-maquinas-de-estado.md). */
export const TRANSICIONES_IMPORTACION: Readonly<
  Record<EstadoImportacion, readonly EstadoImportacion[]>
> = {
  validando: ['lista', 'fallida'],
  lista: ['importada', 'cancelada'],
  importada: [],
  fallida: [],
  cancelada: [],
};

export const MENSAJE_TRANSICION_IMPORTACION = 'La importación no puede pasar a ese estado.';

/** 08 · Una transición no listada responde 409 TRANSICION_INVALIDA. */
export function transicionImportacion(
  de: EstadoImportacion,
  a: EstadoImportacion,
): Resultado<EstadoImportacion> {
  if (TRANSICIONES_IMPORTACION[de].includes(a)) return exito(a);
  return fallo({
    regla: '08',
    codigo: 'TRANSICION_INVALIDA',
    mensaje: MENSAJE_TRANSICION_IMPORTACION,
  });
}
