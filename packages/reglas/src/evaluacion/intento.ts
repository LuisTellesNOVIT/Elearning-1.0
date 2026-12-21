import type { TipoPregunta } from '../banco/banco.js';
import type { EstadoIntento, EstadoMatricula, IntentoResumen } from '../matricula/matricula.js';
import { puedeRendirDesde } from '../matricula/matricula.js';
import { exito, fallo, type Resultado } from '../resultado.js';
import { LIMITES_EVALUACION } from './evaluacion.js';

/**
 * Rendir la evaluación final (HU-T06, #66; 03 §4.5 tablas `intento` y `respuesta_intento`).
 * Reglas RN-PRO-05, RN-EVA-02 a RN-EVA-10 y RN-BAN-06; estados de 08 (intento y matrícula).
 *
 * Mientras NOVIT responde P-75 (#153) los intentos (3) y la espera (24 h) son fijos. Los textos que
 * la especificación no trae se proponen en la pregunta de HU-T06 (MENSAJES_INTENTO).
 */

// ── Lo sorteado (RN-EVA-02, RN-BAN-06) ───────────────────────────────────────

export interface AlternativaSorteada {
  id: string;
  /** Letra en el banco (A–D). En pantalla se muestran en el orden sorteado. */
  letra: string;
  texto: string;
  es_correcta: boolean;
}

/**
 * Pregunta congelada en `intento.preguntas_sorteadas`: además de los ids y el orden guarda el texto,
 * las alternativas y las correctas tal como estaban al sortear (RN-BAN-06, CP-BAN-13). Editar o
 * eliminar la pregunta después no cambia el intento.
 */
export interface PreguntaSorteada {
  pregunta_id: string;
  tipo: TipoPregunta;
  enunciado: string;
  retroalimentacion: string | null;
  alternativas: AlternativaSorteada[];
}

/** Pregunta vigente del banco con sus alternativas en orden de letra. */
export interface PreguntaDelBanco {
  id: string;
  tipo: TipoPregunta;
  enunciado: string;
  retroalimentacion: string | null;
  alternativas: AlternativaSorteada[];
}

/** Fisher-Yates sobre una copia. `azar` devuelve un número en [0, 1). */
export function barajar<T>(lista: readonly T[], azar: () => number = Math.random): T[] {
  const copia = [...lista];
  for (let i = copia.length - 1; i > 0; i -= 1) {
    const j = Math.floor(azar() * (i + 1));
    [copia[i], copia[j]] = [copia[j] as T, copia[i] as T];
  }
  return copia;
}

/**
 * RN-EVA-02 (ajustada por P-188, #496): sortea `cantidad` preguntas y baraja el orden de las
 * preguntas y de sus alternativas; en verdadero o falso las alternativas quedan en su orden
 * (Verdadero, Falso).
 *
 * `anteriores` trae, del más antiguo al más reciente, los ids de las preguntas de cada intento
 * anterior de la matrícula (enviados, expirados o anulados). El sorteo elige primero entre las
 * preguntas que la matrícula no vio; si no alcanzan, completa con las ya vistas, empezando por las
 * que vio hace más tiempo (la última vez que salieron).
 */
export function sortearPreguntas(
  banco: readonly PreguntaDelBanco[],
  cantidad: number,
  azar: () => number = Math.random,
  anteriores: readonly (readonly string[])[] = [],
): PreguntaSorteada[] {
  return elegirPreguntas(banco, cantidad, azar, anteriores).map((p) => ({
    pregunta_id: p.id,
    tipo: p.tipo,
    enunciado: p.enunciado,
    retroalimentacion: p.retroalimentacion,
    alternativas:
      p.tipo === 'verdadero_falso'
        ? [...p.alternativas].sort((a, b) => a.letra.localeCompare(b.letra))
        : barajar(p.alternativas, azar),
  }));
}

/** RN-EVA-02 (P-188): las no vistas primero; luego las vistas hace más tiempo. */
function elegirPreguntas(
  banco: readonly PreguntaDelBanco[],
  cantidad: number,
  azar: () => number,
  anteriores: readonly (readonly string[])[],
): PreguntaDelBanco[] {
  // Índice del intento más reciente en que salió cada pregunta.
  const ultimaVez = new Map<string, number>();
  anteriores.forEach((ids, k) => {
    for (const id of ids) ultimaVez.set(id, k);
  });
  const noVistas = barajar(
    banco.filter((p) => !ultimaVez.has(p.id)),
    azar,
  );
  if (noVistas.length >= cantidad) return noVistas.slice(0, cantidad);
  // Barajar antes de ordenar deja al azar las que se vieron por última vez en el mismo intento.
  const vistas = barajar(
    banco.filter((p) => ultimaVez.has(p.id)),
    azar,
  ).sort((a, b) => (ultimaVez.get(a.id) ?? 0) - (ultimaVez.get(b.id) ?? 0));
  return barajar([...noVistas, ...vistas.slice(0, cantidad - noVistas.length)], azar);
}

/**
 * Ids de las preguntas de `intento.preguntas_sorteadas`, en el formato actual (copia completa) o en
 * el anterior a HU-T06 (solo ids y orden). Para RN-EVA-02 (P-188): qué preguntas ya vio la matrícula.
 */
export function idsSorteados(json: unknown): string[] {
  if (!Array.isArray(json)) return [];
  return (json as unknown[]).flatMap((p) => {
    if (typeof p === 'string') return [p];
    if (typeof p === 'object' && p !== null) {
      const id = (p as Record<string, unknown>).pregunta_id;
      if (typeof id === 'string') return [id];
    }
    return [];
  });
}

const esTexto = (v: unknown): v is string => typeof v === 'string';

/**
 * Lee `intento.preguntas_sorteadas`. Devuelve null si la entrada no trae la copia completa (los
 * intentos anteriores a HU-T06 solo guardaban ids); el servicio la completa desde el banco.
 */
export function leerSorteo(json: unknown): PreguntaSorteada[] | null {
  if (!Array.isArray(json)) return null;
  const preguntas: PreguntaSorteada[] = [];
  for (const p of json as unknown[]) {
    if (typeof p !== 'object' || p === null) return null;
    const q = p as Record<string, unknown>;
    if (!esTexto(q.pregunta_id) || !esTexto(q.enunciado) || !esTexto(q.tipo)) return null;
    if (!Array.isArray(q.alternativas)) return null;
    const alternativas: AlternativaSorteada[] = [];
    for (const a of q.alternativas as unknown[]) {
      if (typeof a !== 'object' || a === null) return null;
      const x = a as Record<string, unknown>;
      if (!esTexto(x.id) || !esTexto(x.texto) || typeof x.es_correcta !== 'boolean') return null;
      alternativas.push({
        id: x.id,
        letra: esTexto(x.letra) ? x.letra : '',
        texto: x.texto,
        es_correcta: x.es_correcta,
      });
    }
    preguntas.push({
      pregunta_id: q.pregunta_id,
      tipo: q.tipo as TipoPregunta,
      enunciado: q.enunciado,
      retroalimentacion: esTexto(q.retroalimentacion) ? q.retroalimentacion : null,
      alternativas,
    });
  }
  return preguntas;
}

// ── Calificación (RN-EVA-03, RN-EVA-04, RN-EVA-08) ───────────────────────────

/**
 * RN-EVA-03: una pregunta es correcta si se marcaron exactamente sus alternativas correctas. En la
 * múltiple no hay puntaje parcial (CP-EVA-03); sin marcar, es incorrecta.
 */
export function esRespuestaCorrecta(
  pregunta: PreguntaSorteada,
  marcadas: readonly string[],
): boolean {
  const correctas = new Set(
    pregunta.alternativas.filter((a) => a.es_correcta).map((a) => a.id.toLowerCase()),
  );
  const elegidas = new Set(marcadas.map((m) => m.toLowerCase()));
  if (elegidas.size === 0 || elegidas.size !== correctas.size) return false;
  for (const id of elegidas) if (!correctas.has(id)) return false;
  return true;
}

/**
 * RN-EVA-03: nota = correctas / total × 20, redondeada a 1 decimal con la media hacia arriba. Se
 * calcula con enteros para que 0.05 no se pierda por la coma flotante: décimas = ⌊(400c + t) / 2t⌋.
 */
export function notaDeIntento(correctas: number, total: number): number {
  if (total <= 0) return 0;
  return Math.floor((400 * correctas + total) / (2 * total)) / 10;
}

export interface Calificacion {
  correctas: number;
  total: number;
  nota: number;
  detalle: { pregunta_id: string; correcta: boolean; marcadas: string[] }[];
}

/** Califica lo respondido; las preguntas sin responder cuentan como incorrectas (RN-EVA-06). */
export function calificarIntento(
  sorteadas: readonly PreguntaSorteada[],
  respuestas: ReadonlyMap<string, readonly string[]>,
): Calificacion {
  const detalle = sorteadas.map((p) => {
    const marcadas = [...(respuestas.get(p.pregunta_id) ?? [])];
    return { pregunta_id: p.pregunta_id, correcta: esRespuestaCorrecta(p, marcadas), marcadas };
  });
  const correctas = detalle.filter((d) => d.correcta).length;
  return {
    correctas,
    total: sorteadas.length,
    nota: notaDeIntento(correctas, sorteadas.length),
    detalle,
  };
}

/** RN-EVA-04: aprueba con nota ≥ la nota mínima guardada en la matrícula. */
export const apruebaCon = (nota: number, notaMinima: number): boolean =>
  Math.round(nota * 10) >= Math.round(notaMinima * 10);

// ── Mensajes ──────────────────────────────────────────────────────────────────

const LIMA = 'America/Lima';

/** RN-EVA-05: «Podrás volver a intentarlo el {fecha} a las {hora}.», en la hora de Lima. */
export function mensajeEspera(desde: Date): string {
  const fecha = new Intl.DateTimeFormat('es-PE', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: LIMA,
  }).format(desde);
  const hora = new Intl.DateTimeFormat('es-PE', {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: LIMA,
  }).format(desde);
  return `Podrás volver a intentarlo el ${fecha} a las ${hora}.`;
}

/**
 * Textos de los 409 y 422 del intento. RN-PRO-05 y RN-EVA-05 traen el suyo; los demás no están en
 * la especificación y se proponen en la pregunta funcional de HU-T06.
 */
export const MENSAJES_INTENTO = {
  /** RN-PRO-05 (409). */
  sinAvance: 'Completa todas las lecciones para rendir la evaluación.',
  /** RN-EVA-07 (409). */
  enCurso: 'Ya tienes un intento en curso. Continúalo desde la evaluación.',
  aprobado: 'Ya aprobaste esta evaluación.',
  agotados: `Ya usaste tus ${LIMITES_EVALUACION.intentos} intentos. Tu administrador puede habilitarte un intento extra.`,
  sinEvaluacion: 'Este curso todavía no tiene evaluación final.',
  bancoInsuficiente: 'La evaluación no está disponible por ahora. Avisa a tu administrador.',
  terminado: 'Este intento ya terminó; no se pueden cambiar sus respuestas.',
  preguntaAjena: 'La respuesta no corresponde a una pregunta de este intento.',
  alternativaAjena: 'La alternativa marcada no corresponde a esta pregunta.',
  unaSola: 'Marca una sola alternativa en esta pregunta.',
  /** RN-EVA-05 y RN-EVA-10 (422): el motivo es obligatorio. */
  motivo: 'Escribe el motivo.',
  motivoLargo: 'El motivo admite hasta 500 caracteres.',
} as const;

export const MOTIVO_MAXIMO = 500;

/** RN-EVA-05 y RN-EVA-10: motivo obligatorio del intento extra y de la anulación (422). */
export function validarMotivo(motivo: unknown): Resultado<string> {
  const texto = typeof motivo === 'string' ? motivo.trim() : '';
  if (texto === '') {
    return fallo({ regla: 'RN-EVA-10', codigo: 'VALIDACION', mensaje: MENSAJES_INTENTO.motivo });
  }
  if (texto.length > MOTIVO_MAXIMO) {
    return fallo({
      regla: 'RN-EVA-10',
      codigo: 'VALIDACION',
      mensaje: MENSAJES_INTENTO.motivoLargo,
    });
  }
  return exito(texto);
}

// ── Estados (08) ──────────────────────────────────────────────────────────────

export const TRANSICIONES_INTENTO: Readonly<Record<EstadoIntento, readonly EstadoIntento[]>> = {
  en_curso: ['enviado', 'expirado', 'anulado'],
  enviado: [],
  expirado: [],
  anulado: [],
};

export const MENSAJE_TRANSICION_INTENTO = 'El intento no puede pasar a ese estado.';

/** 08 · Intento: solo desde en_curso; otra transición responde 409 TRANSICION_INVALIDA. */
export function transicionIntento(de: EstadoIntento, a: EstadoIntento): Resultado<EstadoIntento> {
  if (TRANSICIONES_INTENTO[de].includes(a)) return exito(a);
  return fallo({ regla: '08', codigo: 'TRANSICION_INVALIDA', mensaje: MENSAJE_TRANSICION_INTENTO });
}

// ── Tiempo (RN-EVA-06) ────────────────────────────────────────────────────────

/** Sin tiempo límite, el intento abierto se cierra a las 24 horas de iniciado (decisión #22). */
export const CIERRE_SIN_LIMITE_HORAS = 24;

/**
 * Margen para el envío que llega justo al vencer el tiempo (la pantalla lo envía sola al llegar a
 * 0). Pasado el margen, el servidor lo cierra como expirado con lo guardado.
 */
export const GRACIA_ENVIO_SEGUNDOS = 30;

/** Momento en que vence el intento: el tiempo límite o, sin límite, las 24 horas. */
export function venceIntento(iniciado: Date, tiempoLimiteMin: number | null): Date {
  const minutos = tiempoLimiteMin ?? CIERRE_SIN_LIMITE_HORAS * 60;
  return new Date(iniciado.getTime() + minutos * 60_000);
}

/** ¿El intento en curso ya venció, con el margen de envío? */
export function intentoVencido(
  iniciado: Date,
  tiempoLimiteMin: number | null,
  ahora: Date,
): boolean {
  return (
    ahora.getTime() >
    venceIntento(iniciado, tiempoLimiteMin).getTime() + GRACIA_ENVIO_SEGUNDOS * 1000
  );
}

// ── Intentos de la matrícula (RN-EVA-05, RN-EVA-07) ──────────────────────────

const consume = (i: { estado: EstadoIntento }): boolean =>
  i.estado === 'enviado' || i.estado === 'expirado';

/** Intentos que consumen (enviado y expirado); el anulado no cuenta (decisión #22). */
export const intentosConsumidos = (intentos: readonly { estado: EstadoIntento }[]): number =>
  intentos.filter(consume).length;

/**
 * Intentos que le quedan. Una matrícula `completado` que ya usó los 3 tiene un intento extra
 * habilitado (desaprobado → completado, 08): le queda 1, de uno en uno (decisión #22).
 */
export function intentosRestantes(
  estado: EstadoMatricula,
  consumidos: number,
  intentosMax: number = LIMITES_EVALUACION.intentos,
): number {
  if (estado === 'completado') return consumidos < intentosMax ? intentosMax - consumidos : 1;
  if (estado === 'no_iniciado' || estado === 'en_curso')
    return Math.max(0, intentosMax - consumidos);
  return 0;
}

export interface DatosInicio {
  estado: EstadoMatricula;
  intentos: readonly IntentoResumen[];
  ahora: Date;
  evaluacion: { cantidad_sorteo: number; espera_horas: number; intentos_max: number } | null;
  preguntasVigentes: number;
}

/**
 * ¿Puede iniciar un intento ahora? En este orden: RN-EVA-07 (uno en curso, 409), RN-PRO-05 (avance
 * 100 %: la matrícula está completado, 409), ya aprobó o agotó los intentos (409), el curso tiene
 * evaluación y preguntas suficientes (409) y RN-EVA-05 (24 h desde el último intento que consumió,
 * salvo que después haya uno anulado o sea un intento extra, 409). Devuelve el número del intento:
 * los anulados no cuentan (CP-EVA-14).
 */
export function validarInicioIntento(d: DatosInicio): Resultado<{ nro: number }> {
  const conflicto = (regla: string, mensaje: string) =>
    fallo<{ nro: number }>({ regla, codigo: 'CONFLICTO', mensaje });
  if (d.intentos.some((i) => i.estado === 'en_curso')) {
    return conflicto('RN-EVA-07', MENSAJES_INTENTO.enCurso);
  }
  switch (d.estado) {
    case 'no_iniciado':
    case 'en_curso':
      return conflicto('RN-PRO-05', MENSAJES_INTENTO.sinAvance);
    case 'aprobado':
    case 'vencido':
      return conflicto('RN-EVA-04', MENSAJES_INTENTO.aprobado);
    case 'desaprobado':
      return conflicto('RN-EVA-05', MENSAJES_INTENTO.agotados);
    case 'cerrado':
      return fallo({
        regla: '08',
        codigo: 'TRANSICION_INVALIDA',
        mensaje: MENSAJE_TRANSICION_INTENTO,
      });
    case 'completado':
      break;
  }
  if (d.evaluacion === null) return conflicto('RN-EVA-01', MENSAJES_INTENTO.sinEvaluacion);
  if (d.preguntasVigentes < d.evaluacion.cantidad_sorteo) {
    return conflicto('RN-BAN-07', MENSAJES_INTENTO.bancoInsuficiente);
  }
  const desde = puedeRendirDesde(d.intentos, d.evaluacion.espera_horas, d.evaluacion.intentos_max);
  if (desde !== null && desde.getTime() > d.ahora.getTime()) {
    return conflicto('RN-EVA-05', mensajeEspera(desde));
  }
  return exito({ nro: intentosConsumidos(d.intentos) + 1 });
}

/**
 * Estado de la matrícula después de calificar un intento (08): `completado → aprobado` si la nota
 * alcanza la mínima; `completado → desaprobado` si no y ya consumió los 3 (o el intento extra).
 * Null si no cambia.
 */
export function estadoTrasCalificar(
  estado: EstadoMatricula,
  aprobado: boolean,
  consumidos: number,
  intentosMax: number = LIMITES_EVALUACION.intentos,
): EstadoMatricula | null {
  if (estado !== 'completado') return null;
  if (aprobado) return 'aprobado';
  return consumidos >= intentosMax ? 'desaprobado' : null;
}
