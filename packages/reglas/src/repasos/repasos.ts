import type { PreguntaSorteada } from '../evaluacion/intento.js';
import { exito, fallo, type Resultado } from '../resultado.js';

/**
 * Repaso después de aprobar (T-160 #601, aprobado por NOVIT el 25/12/2026; RN-RPS-01 a RN-RPS-07).
 * Pocas preguntas del banco del curso, días después de aprobar. No cambia la nota ni el certificado y
 * no da puntos.
 */

export type AlcanceRepaso = 'todos' | 'alto_riesgo' | 'elegidos';
export type EstadoRepaso = 'pendiente' | 'respondido' | 'no_respondido';

export interface ConfigRepaso {
  activo: boolean;
  /** Días después de aprobar, de menor a mayor. */
  dias: number[];
  preguntas: number;
  alcance: AlcanceRepaso;
  /** Solo con alcance «elegidos». */
  curso_ids: string[];
  plazo_dias: number;
  avisar_correo: boolean;
}

/** RN-RPS-01: los valores con que empieza mientras nadie los cambie. */
export const CONFIG_REPASO_INICIAL: Readonly<ConfigRepaso> = {
  activo: true,
  dias: [7, 30, 90],
  preguntas: 3,
  alcance: 'todos',
  curso_ids: [],
  plazo_dias: 7,
  avisar_correo: true,
};

export const LIMITES_REPASO = { diasMaximo: 365, repasosMaximo: 5 } as const;
export const PREGUNTAS_REPASO: readonly number[] = [1, 2, 3, 5];
export const PLAZOS_REPASO: readonly number[] = [3, 7, 15];

export const MENSAJES_REPASO = {
  dias: 'Escribe entre 1 y 5 repasos, cada uno con un número de 1 a 365 días.',
  diasRepetidos: 'Ese día ya está en la lista.',
  preguntas: 'Elige 1, 2, 3 o 5 preguntas.',
  plazo: 'Elige un plazo de 3, 7 o 15 días.',
  cursos: 'Elige al menos un curso.',
  cursoAjeno: 'Uno de los cursos elegidos ya no está disponible.',
  cerrado: 'El plazo para responder este repaso terminó.',
  yaRespondida: 'Ya respondiste esta pregunta.',
  preguntaAjena: 'La respuesta no corresponde a una pregunta de este repaso.',
  alternativaAjena: 'La alternativa marcada no corresponde a esta pregunta.',
  sinMarcar: 'Marca tu respuesta.',
  unaSola: 'Marca una sola alternativa en esta pregunta.',
  transicion: 'El repaso no puede pasar a ese estado.',
} as const;

export interface ErrorConfigRepaso {
  campo: keyof ConfigRepaso;
  mensaje: string;
}

/** RN-RPS-02: valida la configuración y la devuelve ordenada y sin sobrantes. */
export function validarConfigRepaso(
  c: ConfigRepaso,
): { ok: true; valor: ConfigRepaso } | { ok: false; errores: ErrorConfigRepaso[] } {
  const errores: ErrorConfigRepaso[] = [];
  const enRango = c.dias.every(
    (d) => Number.isInteger(d) && d >= 1 && d <= LIMITES_REPASO.diasMaximo,
  );
  if (c.dias.length < 1 || c.dias.length > LIMITES_REPASO.repasosMaximo || !enRango) {
    errores.push({ campo: 'dias', mensaje: MENSAJES_REPASO.dias });
  } else if (new Set(c.dias).size !== c.dias.length) {
    errores.push({ campo: 'dias', mensaje: MENSAJES_REPASO.diasRepetidos });
  }
  if (!PREGUNTAS_REPASO.includes(c.preguntas)) {
    errores.push({ campo: 'preguntas', mensaje: MENSAJES_REPASO.preguntas });
  }
  if (!PLAZOS_REPASO.includes(c.plazo_dias)) {
    errores.push({ campo: 'plazo_dias', mensaje: MENSAJES_REPASO.plazo });
  }
  if (c.alcance === 'elegidos' && c.curso_ids.length === 0) {
    errores.push({ campo: 'curso_ids', mensaje: MENSAJES_REPASO.cursos });
  }
  if (errores.length > 0) return { ok: false, errores };
  return {
    ok: true,
    valor: {
      ...c,
      dias: [...c.dias].sort((a, b) => a - b),
      curso_ids: c.alcance === 'elegidos' ? [...new Set(c.curso_ids)].sort() : [],
    },
  };
}

/** RN-RPS-01: manda la de la empresa; si no tiene, la de su aseguradora; si no, la inicial. */
export function configRepasoVigente(
  deEmpresa: ConfigRepaso | null | undefined,
  deAseguradora: ConfigRepaso | null | undefined,
): ConfigRepaso {
  return (
    deEmpresa ??
    deAseguradora ?? { ...CONFIG_REPASO_INICIAL, dias: [...CONFIG_REPASO_INICIAL.dias] }
  );
}

/** RN-RPS-02: ¿el curso tiene repaso con esta configuración? */
export function cursoConRepaso(
  c: ConfigRepaso,
  curso: { id: string; alto_riesgo: boolean },
): boolean {
  if (!c.activo) return false;
  if (c.alcance === 'todos') return true;
  if (c.alcance === 'alto_riesgo') return curso.alto_riesgo;
  return c.curso_ids.includes(curso.id);
}

const DIA_MS = 86_400_000;

/**
 * Días que se recupera un repaso si la tarea no corrió el día que tocaba. Pasados, ya no se crea: así
 * activar el repaso no manda de golpe los de cursos aprobados hace tiempo.
 */
export const DIAS_DE_GRACIA = 2;

/**
 * RN-RPS-03: qué repaso le toca hoy a quien aprobó en `aprobado` (fechas de Lima). Como máximo uno por
 * día: el más reciente de los que tocan.
 */
export function repasoQueToca(dias: readonly number[], aprobado: Date, hoy: Date): number | null {
  const pasados = Math.round((hoy.getTime() - aprobado.getTime()) / DIA_MS);
  const tocan = dias.filter((d) => d <= pasados && pasados - d <= DIAS_DE_GRACIA);
  return tocan.length === 0 ? null : Math.max(...tocan);
}

/** RN-RPS-04: vence al terminar el último día del plazo, en la hora de Lima (UTC−5 todo el año). */
export function venceRepaso(hoy: Date, plazoDias: number): Date {
  return new Date(hoy.getTime() + (plazoDias + 1) * DIA_MS + 5 * 3_600_000 - 1000);
}

export interface RespuestaRepaso {
  pregunta_id: string;
  marcadas: string[];
  correcta: boolean;
}

/** RN-RPS-05: comprueba lo marcado en una pregunta aún sin responder. */
export function validarRespuestaRepaso(
  preguntas: readonly PreguntaSorteada[],
  respondidas: readonly Pick<RespuestaRepaso, 'pregunta_id'>[],
  preguntaId: string,
  marcadas: readonly string[],
): Resultado<PreguntaSorteada> {
  const error = (codigo: 'VALIDACION' | 'CONFLICTO', mensaje: string) =>
    fallo({ regla: 'RN-RPS-05', codigo, mensaje });
  const pregunta = preguntas.find((p) => p.pregunta_id === preguntaId);
  if (pregunta === undefined) return error('VALIDACION', MENSAJES_REPASO.preguntaAjena);
  if (respondidas.some((r) => r.pregunta_id === preguntaId)) {
    return error('CONFLICTO', MENSAJES_REPASO.yaRespondida);
  }
  const unicas = new Set(marcadas);
  if (unicas.size === 0) return error('VALIDACION', MENSAJES_REPASO.sinMarcar);
  const suyas = new Set(pregunta.alternativas.map((a) => a.id));
  if ([...unicas].some((m) => !suyas.has(m))) {
    return error('VALIDACION', MENSAJES_REPASO.alternativaAjena);
  }
  if (pregunta.tipo !== 'multiple' && unicas.size > 1) {
    return error('VALIDACION', MENSAJES_REPASO.unaSola);
  }
  return exito(pregunta);
}

/** Lee `repaso.respuestas`; lo que no tenga la forma esperada se ignora. */
export function leerRespuestasRepaso(json: unknown): RespuestaRepaso[] {
  if (!Array.isArray(json)) return [];
  return (json as unknown[]).flatMap((r) => {
    if (typeof r !== 'object' || r === null) return [];
    const { pregunta_id, marcadas, correcta } = r as Record<string, unknown>;
    if (typeof pregunta_id !== 'string' || typeof correcta !== 'boolean') return [];
    if (!Array.isArray(marcadas)) return [];
    return [{ pregunta_id, correcta, marcadas: marcadas.map(String) }];
  });
}

/** 08 · Repaso: respondido y no_respondido son finales. */
export const TRANSICIONES_REPASO: Readonly<Record<EstadoRepaso, readonly EstadoRepaso[]>> = {
  pendiente: ['respondido', 'no_respondido'],
  respondido: [],
  no_respondido: [],
};

export function transicionRepaso(de: EstadoRepaso, a: EstadoRepaso): Resultado<EstadoRepaso> {
  if (TRANSICIONES_REPASO[de].includes(a)) return exito(a);
  return fallo({ regla: '08', codigo: 'TRANSICION_INVALIDA', mensaje: MENSAJES_REPASO.transicion });
}

// ── Resultados (RN-RPS-07) ───────────────────────────────────────────────────

export interface RepasoParaResultados {
  curso_id: string;
  estado: EstadoRepaso;
  preguntas: readonly PreguntaSorteada[];
  respuestas: readonly RespuestaRepaso[];
}

export interface PreguntaFallada {
  pregunta_id: string;
  curso_id: string;
  enunciado: string;
  explicacion: string | null;
  respuestas: number;
  fallas: number;
}

const pct = (parte: number, total: number): number | null =>
  total === 0 ? null : Math.round((100 * parte) / total);

export interface CifrasRepaso {
  enviados: number;
  respondidos: number;
  pendientes: number;
  no_respondidos: number;
  /** % de respuestas correctas; nulo sin respuestas. */
  aciertos_pct: number | null;
}

export function cifrasDeRepasos(lista: readonly RepasoParaResultados[]): CifrasRepaso {
  const n = (e: EstadoRepaso) => lista.filter((r) => r.estado === e).length;
  const respuestas = lista.flatMap((r) => r.respuestas);
  return {
    enviados: lista.length,
    respondidos: n('respondido'),
    pendientes: n('pendiente'),
    no_respondidos: n('no_respondido'),
    aciertos_pct: pct(respuestas.filter((r) => r.correcta).length, respuestas.length),
  };
}

/** Las preguntas con más fallas: las que conviene reforzar en la charla. */
export function preguntasMasFalladas(
  lista: readonly RepasoParaResultados[],
  maximo = 5,
): PreguntaFallada[] {
  const porId = new Map<string, PreguntaFallada>();
  for (const repaso of lista) {
    for (const r of repaso.respuestas) {
      const p = repaso.preguntas.find((x) => x.pregunta_id === r.pregunta_id);
      if (p === undefined) continue;
      const fila = porId.get(p.pregunta_id) ?? {
        pregunta_id: p.pregunta_id,
        curso_id: repaso.curso_id,
        enunciado: p.enunciado,
        explicacion: p.retroalimentacion,
        respuestas: 0,
        fallas: 0,
      };
      fila.respuestas += 1;
      if (!r.correcta) fila.fallas += 1;
      porId.set(p.pregunta_id, fila);
    }
  }
  return [...porId.values()]
    .filter((p) => p.fallas > 0)
    .sort(
      (a, b) =>
        b.fallas - a.fallas ||
        b.fallas / b.respuestas - a.fallas / a.respuestas ||
        a.enunciado.localeCompare(b.enunciado, 'es'),
    )
    .slice(0, maximo);
}
