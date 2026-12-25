/**
 * Insignias y avisos de logros (HU-T10 #88; RN-LOG-05, RN-LOG-06, RN-LOG-08; P-133 #254, P-159 #323).
 * Funciones puras: la API reúne los hechos de la persona y aquí se decide qué insignias le
 * corresponden. Las insignias se otorgan una sola vez y no se quitan (único usuario–insignia).
 */

import {
  type ClaveInsignia,
  INSIGNIAS,
  type MotivoPuntos,
  type NivelPorPuntos,
  nivelPorPuntos,
  subeDeNivel,
} from './logros.js';

/** Umbrales de RN-LOG-06, los mismos que insignia.regla del catálogo. */
export const UMBRAL_RACHA_INSIGNIA = 6;
export const UMBRAL_MARATONISTA = 10;
export const UMBRAL_MENTOR = 25;
export const NOTA_PERFECTA = 20;
export const TOP_DESTACADO = 10;

/**
 * Hechos de una persona que deciden sus insignias. Cada campo es opcional: quien llama reúne solo
 * los de las insignias que revisa (p. ej. al completar una lección, solo la racha).
 */
export interface HechosInsignias {
  /** Certificados emitidos, en cualquier estado («Primer certificado»). */
  certificados?: number;
  /** Semanas activas seguidas (RN-LOG-04, rachaActual). */
  racha?: number;
  /** Cursos distintos con una matrícula aprobado o vencido («Maratonista»). */
  cursosAprobados?: number;
  /** Aprobó una evaluación final en el intento 1 («A la primera»). */
  aprobadaEnPrimerIntento?: boolean;
  /** Sacó 20 en una evaluación final («Puntaje perfecto»). */
  notaPerfecta?: boolean;
  /** Preguntas distintas de otras personas en las que comentó («Mentor»). */
  preguntasComentadas?: number;
  /** Aprobó todos los cursos de alguna ruta activa asignada («Ruta completa»). */
  rutaCompleta?: boolean;
  /** Posición en el ranking de comunidad de su empresa (RN-COM-10); null si no aparece. */
  posicionRanking?: number | null;
  /** Puntos de comunidad de la ventana del ranking. */
  puntosComunidad?: number;
  /**
   * «Al día» (P-159): pares trabajador–curso obligatorio del universo de RN-REP-04 y cuántos cumplen
   * (certificado vigente o por vencer).
   */
  obligatorios?: { asignados: number; cumplen: number };
}

/**
 * RN-LOG-06: claves de las insignias que los hechos dan por ganadas, en el orden del catálogo. No
 * mira lo ya obtenido: el único de insignia_usuario descarta lo repetido.
 */
export function insigniasGanadas(h: HechosInsignias): ClaveInsignia[] {
  const ganadas = new Set<ClaveInsignia>();
  if ((h.certificados ?? 0) >= 1) ganadas.add('primer_certificado');
  if ((h.racha ?? 0) >= UMBRAL_RACHA_INSIGNIA) ganadas.add('racha_6_semanas');
  if ((h.cursosAprobados ?? 0) >= UMBRAL_MARATONISTA) ganadas.add('maratonista');
  if (h.aprobadaEnPrimerIntento === true) ganadas.add('a_la_primera');
  if (h.notaPerfecta === true) ganadas.add('puntaje_perfecto');
  if ((h.preguntasComentadas ?? 0) >= UMBRAL_MENTOR) ganadas.add('mentor');
  if (h.rutaCompleta === true) ganadas.add('ruta_completa');
  if (esColaboradorDestacado(h.posicionRanking ?? null, h.puntosComunidad ?? 0)) {
    ganadas.add('colaborador_destacado');
  }
  if (h.obligatorios !== undefined && estaAlDia(h.obligatorios)) ganadas.add('al_dia');
  return INSIGNIAS.map((i) => i.clave).filter((c) => ganadas.has(c));
}

/**
 * P-159 (#323): «Colaborador destacado» = en el top 10 del ranking de su empresa (RN-COM-10) con al
 * menos 1 punto de comunidad.
 */
export const esColaboradorDestacado = (posicion: number | null, puntosComunidad: number): boolean =>
  posicion !== null && posicion >= 1 && posicion <= TOP_DESTACADO && puntosComunidad >= 1;

/**
 * P-159 (#323): «Al día» = al menos un curso obligatorio en el universo de RN-REP-04 y que cumpla en
 * todos. Quien no tiene cursos obligatorios no la recibe.
 */
export const estaAlDia = (o: { asignados: number; cumplen: number }): boolean =>
  o.asignados >= 1 && o.cumplen === o.asignados;

/** Insignias que revisa el proceso retroactivo (RN-LOG-07): todas menos «Colaborador destacado». */
export const INSIGNIAS_RETROACTIVAS: readonly ClaveInsignia[] = Object.freeze(
  INSIGNIAS.map((i) => i.clave).filter((c) => c !== 'colaborador_destacado'),
);

/** Tipo de la notificación de la campana (notificacion.tipo) de cada aviso de logros. */
export const TIPO_AVISO_INSIGNIA = 'insignia';
export const TIPO_AVISO_NIVEL = 'nivel';
/** Enlace interno de los avisos de logros. */
export const ENLACE_LOGROS = '/logros';

/** RN-LOG-08: título del aviso en la campana al obtener una insignia. */
export const tituloAvisoInsignia = (nombre: string): string => `Obtuviste la insignia «${nombre}».`;

/** RN-LOG-08: título del aviso en la campana al subir de nivel. */
export const tituloAvisoNivel = (n: NivelPorPuntos): string =>
  `Subiste al nivel ${String(n.nivel.numero)} · ${n.nivel.nombre}.`;

/** RN-LOG-05 y RN-LOG-08: el aviso de nivel si los puntos cruzaron un umbral; si no, null. */
export function avisoDeNivel(antes: number, despues: number): string | null {
  return subeDeNivel(antes, despues) ? tituloAvisoNivel(nivelPorPuntos(despues)) : null;
}

/** Datos de la referencia de un movimiento de puntos para describirlo en Logros. */
export interface ReferenciaMovimiento {
  /** Título de la lección (motivo leccion) o del curso (motivo curso_aprobado). */
  titulo?: string | null;
  /** Lunes de la semana pagada (motivo racha), AAAA-MM-DD. */
  semana?: string | null;
}

const ddmmaaaa = (iso: string): string => {
  const [a, m, d] = iso.split('-');
  return `${d ?? ''}/${m ?? ''}/${a ?? ''}`;
};

/** «Últimos movimientos» de Logros: el texto de cada movimiento de puntos (P-133 #254). */
export function descripcionMovimiento(motivo: MotivoPuntos, r: ReferenciaMovimiento = {}): string {
  switch (motivo) {
    case 'leccion':
      return r.titulo
        ? `Completaste la lección «${r.titulo}»`
        : 'Completaste una lección que ya no está en el curso';
    case 'curso_aprobado':
      return r.titulo ? `Aprobaste el curso «${r.titulo}»` : 'Aprobaste un curso';
    case 'racha':
      return r.semana
        ? `Racha semanal · semana del ${ddmmaaaa(r.semana)}`
        : 'Mantuviste tu racha semanal';
    case 'comunidad':
      return 'Participaste en la comunidad';
  }
}

/** «Cómo ganar puntos» de Logros (prototipo; RN-LOG-01 a RN-LOG-04). */
export const COMO_GANAR_PUNTOS: readonly { texto: string; motivo: MotivoPuntos }[] = Object.freeze([
  { texto: 'Completar una lección', motivo: 'leccion' },
  { texto: 'Aprobar un curso', motivo: 'curso_aprobado' },
  { texto: 'Participar en la comunidad', motivo: 'comunidad' },
  { texto: 'Mantener tu racha semanal', motivo: 'racha' },
]);
