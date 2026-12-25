import { avisoSorteo } from '../banco/banco.js';

/**
 * Configuración de la evaluación final de un curso (HU-A05, #69; 03 §4.5 tabla `evaluacion`).
 * Reglas RN-EVA-01, RN-EVA-04, RN-EVA-05, RN-EVA-06, RN-EVA-09 y RN-BAN-01.
 *
 * Mientras NOVIT responde P-75 (#153) se aplica su propuesta conservadora: 3 intentos y 24 horas de
 * espera fijos (la API rechaza otro valor con 422), tiempo límite vacío o de 5 a 180 minutos y
 * «mostrar respuestas» apagado por defecto. Los textos que la regla no trae siguen P-91 (#176).
 */

/**
 * Cantidades que ofrece la pantalla (NOVIT, 24/12/2026, #565). RN-EVA-01 sigue aceptando de 5 a 50.
 * La primera es la sugerida cuando el catálogo general aún no tiene evaluaciones.
 */
export const OPCIONES_SORTEO = [5, 10, 20] as const;

export const LIMITES_EVALUACION = {
  /** RN-EVA-01 */
  sorteoMinimo: 5,
  sorteoMaximo: 50,
  /** Mismo rango que la nota mínima de la empresa (RN-ORG-06), con un decimal (NUMERIC(4,1)). */
  notaMinima: 11,
  notaMaxima: 20,
  /** RN-EVA-05, P-75 (#153): fijos. */
  intentos: 3,
  esperaHoras: 24,
  /** RN-EVA-06, P-75 (#153): nulo = sin límite. */
  tiempoMinimo: 5,
  tiempoMaximo: 180,
} as const;

/** RN-EVA-04: nota mínima por defecto (03 §4.5: «Default empresa.nota_minima (14)»). */
export const NOTA_MINIMA_EVALUACION_POR_DEFECTO = 14;

/** RN-EVA-09, P-75 (#153): no se revelan las correctas salvo que el admin lo pida. */
export const MOSTRAR_RESPUESTAS_POR_DEFECTO = false;

export const MENSAJES_EVALUACION = {
  sorteoRango: 'La cantidad de preguntas a sortear debe ser un número entero de 5 a 50.',
  notaRango: 'La nota mínima debe estar entre 11.0 y 20.0, con un decimal como máximo.',
  intentos: 'Cada trabajador tiene 3 intentos; este valor no se puede cambiar.',
  espera: 'La espera entre intentos es de 24 horas; este valor no se puede cambiar.',
  tiempo: 'El tiempo límite debe ser de 5 a 180 minutos. Déjalo vacío para no poner límite.',
  mostrar: 'Indica si se muestran las respuestas al terminar (sí o no).',
  /** RN-BAN-01 (409). */
  bancoAjeno: 'La evaluación solo puede usar el banco de preguntas de su curso.',
  /** El curso todavía no tiene banco (se crea con el curso, #159). */
  sinBanco: 'El curso todavía no tiene banco de preguntas.',
} as const;

/** Lo que llega en el cuerpo de PUT /cursos/{id}/evaluacion: se valida aquí, no en el DTO. */
export interface EntradaEvaluacion {
  cantidad_sorteo?: unknown;
  nota_minima?: unknown;
  intentos_max?: unknown;
  espera_horas?: unknown;
  tiempo_limite_min?: unknown;
  mostrar_respuestas?: unknown;
}

export interface EvaluacionValidada {
  cantidad_sorteo: number;
  nota_minima: number;
  intentos_max: number;
  espera_horas: number;
  tiempo_limite_min: number | null;
  mostrar_respuestas: boolean;
}

export interface ErrorEvaluacion {
  campo: keyof EvaluacionValidada;
  regla: string;
  mensaje: string;
}

export type ValidacionEvaluacion =
  { ok: true; evaluacion: EvaluacionValidada } | { ok: false; errores: ErrorEvaluacion[] };

const esEntero = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v);

/** ¿Tiene a lo más un decimal? 14.5 sí; 14.55 no. Tolera el error de coma flotante. */
const unDecimal = (v: number): boolean => Math.abs(v * 10 - Math.round(v * 10)) < 1e-9;

/**
 * Valida la configuración completa (PUT reemplaza todo). Los campos opcionales que no llegan toman
 * su valor por defecto: `notaPorDefecto` (la de la empresa del curso, RN-EVA-04), 3 intentos, 24 h,
 * sin tiempo límite y sin mostrar respuestas.
 *
 * RN-EVA-01: el sorteo va de 5 a 50 y no pasa de las preguntas vigentes del banco; si las pasa, el
 * mensaje es el del aviso de RN-BAN-07 («La evaluación sortea 33 preguntas, pero el banco solo
 * tiene 32.»).
 */
export function validarEvaluacion(
  entrada: EntradaEvaluacion,
  preguntasEnBanco: number,
  notaPorDefecto: number = NOTA_MINIMA_EVALUACION_POR_DEFECTO,
  /** Solo fuera de producción (NOVIT, 25/12/2026): acepta 0, para repetir el examen sin esperar. */
  permiteSinEspera = false,
): ValidacionEvaluacion {
  const L = LIMITES_EVALUACION;
  const errores: ErrorEvaluacion[] = [];
  const error = (campo: keyof EvaluacionValidada, regla: string, mensaje: string) => {
    errores.push({ campo, regla, mensaje });
  };

  const sorteo = entrada.cantidad_sorteo;
  if (!esEntero(sorteo) || sorteo < L.sorteoMinimo || sorteo > L.sorteoMaximo) {
    error('cantidad_sorteo', 'RN-EVA-01', MENSAJES_EVALUACION.sorteoRango);
  } else if (sorteo > preguntasEnBanco) {
    error(
      'cantidad_sorteo',
      'RN-EVA-01',
      avisoSorteo(sorteo, preguntasEnBanco)?.mensaje ?? MENSAJES_EVALUACION.sorteoRango,
    );
  }

  const nota = entrada.nota_minima ?? notaPorDefecto;
  if (
    typeof nota !== 'number' ||
    !Number.isFinite(nota) ||
    nota < L.notaMinima ||
    nota > L.notaMaxima ||
    !unDecimal(nota)
  ) {
    error('nota_minima', 'RN-EVA-04', MENSAJES_EVALUACION.notaRango);
  }

  const intentos = entrada.intentos_max ?? L.intentos;
  if (intentos !== L.intentos) error('intentos_max', 'RN-EVA-05', MENSAJES_EVALUACION.intentos);

  const espera = entrada.espera_horas ?? L.esperaHoras;
  const sinEspera = permiteSinEspera && espera === 0;
  if (espera !== L.esperaHoras && !sinEspera)
    error('espera_horas', 'RN-EVA-05', MENSAJES_EVALUACION.espera);

  const tiempo = entrada.tiempo_limite_min ?? null;
  if (
    tiempo !== null &&
    (!esEntero(tiempo) || tiempo < L.tiempoMinimo || tiempo > L.tiempoMaximo)
  ) {
    error('tiempo_limite_min', 'RN-EVA-06', MENSAJES_EVALUACION.tiempo);
  }

  const mostrar = entrada.mostrar_respuestas ?? MOSTRAR_RESPUESTAS_POR_DEFECTO;
  if (typeof mostrar !== 'boolean') {
    error('mostrar_respuestas', 'RN-EVA-09', MENSAJES_EVALUACION.mostrar);
  }

  if (errores.length > 0) return { ok: false, errores };
  return {
    ok: true,
    evaluacion: {
      cantidad_sorteo: sorteo as number,
      nota_minima: Math.round((nota as number) * 10) / 10,
      intentos_max: L.intentos,
      espera_horas: sinEspera ? 0 : L.esperaHoras,
      tiempo_limite_min: tiempo as number | null,
      mostrar_respuestas: mostrar as boolean,
    },
  };
}

/**
 * RN-EVA-04 (decisión #21): de dónde sale la nota mínima que se copia en la matrícula. En un curso
 * del catálogo general manda la de la empresa; en un curso propio, la de su evaluación.
 */
export const origenNotaMinima = (cursoEmpresaId: string | null): 'empresa' | 'evaluacion' =>
  cursoEmpresaId === null ? 'empresa' : 'evaluacion';
