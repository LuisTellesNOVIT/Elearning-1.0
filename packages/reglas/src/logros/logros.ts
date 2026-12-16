/**
 * Logros (HU-T10, #88; T-33, #262): puntos, niveles, racha, tope diario de comunidad e insignias
 * (RN-LOG-01 a RN-LOG-07, P-133 #254, P-159 #323). Funciones puras: el libro de puntos y sus únicos
 * están en la base (registro_puntos) y el servicio de puntos de la API los usa.
 */

import { lunesDeLima } from '../activacion/panel.js';

/** Motivos de registro_puntos (05, motivo_puntos). */
export type MotivoPuntos = 'leccion' | 'curso_aprobado' | 'racha' | 'comunidad';

/** RN-LOG-01 a RN-LOG-04 (P-133, #254): puntos de cada motivo. */
export const PUNTOS_POR_MOTIVO: Readonly<Record<MotivoPuntos, number>> = Object.freeze({
  leccion: 50,
  curso_aprobado: 200,
  comunidad: 15,
  racha: 100,
});

/** RN-LOG-03: publicaciones o comentarios propios que suman por día de Lima (75 puntos). */
export const TOPE_DIARIO_COMUNIDAD = 5;

/** RN-LOG-04: semanas activas seguidas desde las que paga la racha (la primera semana no paga). */
export const RACHA_MINIMA_PAGADA = 2;

export interface Nivel {
  numero: number;
  nombre: string;
  /** Puntos acumulados desde los que se alcanza. */
  desde: number;
}

/** RN-LOG-05 (P-133, #254): los 6 niveles por puntos acumulados. */
export const NIVELES: readonly Nivel[] = Object.freeze<Nivel[]>([
  { numero: 1, nombre: 'Aprendiz', desde: 0 },
  { numero: 2, nombre: 'Observador', desde: 300 },
  { numero: 3, nombre: 'Practicante', desde: 700 },
  { numero: 4, nombre: 'Prevencionista', desde: 1200 },
  { numero: 5, nombre: 'Líder en prevención', desde: 1600 },
  { numero: 6, nombre: 'Referente SST', desde: 2500 },
]);

export interface NivelPorPuntos {
  nivel: Nivel;
  /** Siguiente nivel; null en el último. */
  siguiente: Nivel | null;
  /** Puntos que faltan para el siguiente nivel; null en el último. */
  faltan: number | null;
}

/** RN-LOG-05: nivel de unos puntos acumulados y lo que falta para el siguiente. */
export function nivelPorPuntos(puntos: number): NivelPorPuntos {
  const total = Number.isFinite(puntos) ? Math.max(0, Math.floor(puntos)) : 0;
  let indice = 0;
  NIVELES.forEach((n, i) => {
    if (total >= n.desde) indice = i;
  });
  const nivel = NIVELES[indice] as Nivel;
  const siguiente = NIVELES[indice + 1] ?? null;
  return { nivel, siguiente, faltan: siguiente === null ? null : siguiente.desde - total };
}

/** RN-LOG-05 y RN-LOG-08: ¿al pasar de `antes` a `despues` puntos sube de nivel? (aviso en la campana). */
export const subeDeNivel = (antes: number, despues: number): boolean =>
  nivelPorPuntos(despues).nivel.numero > nivelPorPuntos(antes).nivel.numero;

const DIA_MS = 86_400_000;
const LIMA_MS = 5 * 3_600_000;

/** Día de Lima (UTC−5, sin horario de verano) de un instante, como AAAA-MM-DD. */
export function diaLima(instante: Date): string {
  return new Date(instante.getTime() - LIMA_MS).toISOString().slice(0, 10);
}

/**
 * RN-LOG-04: lunes (AAAA-MM-DD) de la semana de Lima de un instante; las semanas van de lunes a
 * domingo. Es la misma semana del seguimiento de la activación (lunesDeLima, RN-ACT-15).
 */
export const semanaDeLima = (instante: Date): string => lunesDeLima(instante);

/** Lunes de la semana anterior a la del lunes dado (AAAA-MM-DD). */
export function semanaAnterior(lunes: string): string {
  return new Date(Date.parse(`${lunes}T00:00:00Z`) - 7 * DIA_MS).toISOString().slice(0, 10);
}

/** Semanas activas seguidas que terminan en `ultima` (0 si `ultima` no es activa). */
export function semanasSeguidas(activas: Iterable<string>, ultima: string): number {
  const conjunto = new Set(activas);
  let cuenta = 0;
  for (let semana = ultima; conjunto.has(semana); semana = semanaAnterior(semana)) cuenta += 1;
  return cuenta;
}

/**
 * RN-LOG-04: la racha es el número de semanas activas seguidas que termina en la semana en curso o en
 * la anterior. `activas` son los lunes de las semanas con al menos una lección completada.
 */
export function rachaActual(activas: Iterable<string>, ahora: Date): number {
  const lista = [...activas];
  const enCurso = semanaDeLima(ahora);
  const desdeEnCurso = semanasSeguidas(lista, enCurso);
  return desdeEnCurso > 0 ? desdeEnCurso : semanasSeguidas(lista, semanaAnterior(enCurso));
}

/**
 * RN-LOG-04: el job del lunes a las 00:15 de Lima paga +100 a quien cerró una semana activa que lleva
 * su racha a 2 o más semanas. Devuelve el lunes de la semana cerrada que paga, o null si no paga. La
 * semana cerrada es la anterior a la de `ahora`.
 */
export function semanaDeRachaPagada(activas: Iterable<string>, ahora: Date): string | null {
  const cerrada = semanaAnterior(semanaDeLima(ahora));
  return semanasSeguidas(activas, cerrada) >= RACHA_MINIMA_PAGADA ? cerrada : null;
}

/**
 * RN-LOG-03: ¿un aporte de comunidad suma puntos? Solo los primeros 5 de cada día de Lima.
 * `aportesConPuntosHoy` son los movimientos de motivo comunidad que la persona ya tiene ese día.
 */
export const aporteSumaPuntos = (aportesConPuntosHoy: number): boolean =>
  aportesConPuntosHoy < TOPE_DIARIO_COMUNIDAD;

/** Límites UTC del día de Lima de un instante: [desde, hasta). */
export function limitesDiaLima(instante: Date): { desde: Date; hasta: Date } {
  const desde = new Date(Date.parse(`${diaLima(instante)}T00:00:00Z`) + LIMA_MS);
  return { desde, hasta: new Date(desde.getTime() + DIA_MS) };
}

/** Clave de una insignia (insignia.clave): la web elige el ícono por ella (RN-LOG-06). */
export type ClaveInsignia =
  | 'primer_certificado'
  | 'racha_6_semanas'
  | 'maratonista'
  | 'a_la_primera'
  | 'puntaje_perfecto'
  | 'mentor'
  | 'ruta_completa'
  | 'colaborador_destacado'
  | 'al_dia';

export interface InsigniaCatalogo {
  clave: ClaveInsignia;
  nombre: string;
  descripcion: string;
  /** insignia.regla: la condición en JSON. */
  regla: Readonly<Record<string, number | boolean>>;
}

/**
 * RN-LOG-06 (P-133 #254, P-159 #323): el catálogo de 9 insignias. La migración
 * 20261228000000_etapa_4_comunidad lo inserta en todo ambiente con estos mismos datos
 * (esquema-etapa-4.integracion.test.ts los compara).
 */
export const INSIGNIAS: readonly InsigniaCatalogo[] = Object.freeze<InsigniaCatalogo[]>([
  {
    clave: 'primer_certificado',
    nombre: 'Primer certificado',
    descripcion: 'Obtuviste tu primer certificado.',
    regla: { certificados_emitidos: 1 },
  },
  {
    clave: 'racha_6_semanas',
    nombre: 'Racha de 6 semanas',
    descripcion: 'Completaste lecciones 6 semanas seguidas.',
    regla: { racha_semanas: 6 },
  },
  {
    clave: 'maratonista',
    nombre: 'Maratonista',
    descripcion: 'Aprobaste 10 cursos distintos.',
    regla: { cursos_aprobados: 10 },
  },
  {
    clave: 'a_la_primera',
    nombre: 'A la primera',
    descripcion: 'Aprobaste una evaluación final en el primer intento.',
    regla: { aprobada_en_intento: 1 },
  },
  {
    clave: 'puntaje_perfecto',
    nombre: 'Puntaje perfecto',
    descripcion: 'Sacaste 20 de 20 en una evaluación final.',
    regla: { nota_final: 20 },
  },
  {
    clave: 'mentor',
    nombre: 'Mentor',
    descripcion: 'Comentaste en 25 preguntas distintas de otras personas.',
    regla: { preguntas_comentadas: 25 },
  },
  {
    clave: 'ruta_completa',
    nombre: 'Ruta completa',
    descripcion: 'Aprobaste todos los cursos de una ruta asignada.',
    regla: { ruta_completa: true },
  },
  {
    clave: 'colaborador_destacado',
    nombre: 'Colaborador destacado',
    descripcion: 'Entraste al top 10 del ranking de colaboradores de tu empresa.',
    regla: { ranking_top: 10, puntos_comunidad_minimos: 1 },
  },
  {
    clave: 'al_dia',
    nombre: 'Al día',
    descripcion: 'Tienes todos tus cursos obligatorios con certificado vigente.',
    regla: { obligatorios_al_dia: true, obligatorios_minimos: 1 },
  },
]);

/** Siguiente instante con hora y minuto de Lima dados (UTC−5) después de `desde`; `lunes` lo fija en lunes. */
function siguienteHoraLima(desde: Date, hora: number, minuto: number, lunes: boolean): Date {
  const base = Date.UTC(
    desde.getUTCFullYear(),
    desde.getUTCMonth(),
    desde.getUTCDate(),
    hora + 5,
    minuto,
  );
  let cuando = base - DIA_MS;
  const valido = (t: number) =>
    t > desde.getTime() && (!lunes || new Date(t - LIMA_MS).getUTCDay() === 1);
  while (!valido(cuando)) cuando += DIA_MS;
  return new Date(cuando);
}

/** RN-LOG-04: la racha se paga los lunes a las 00:15 de Lima. La siguiente corrida después de `desde`. */
export const siguienteCorridaRacha = (desde: Date): Date => siguienteHoraLima(desde, 0, 15, true);

/**
 * P-159 (#323): job diario de logros a las 00:30 de Lima (insignias diarias y sincronización de miembros
 * de comunidades, RN-COM-09). La siguiente corrida después de `desde`.
 */
export const siguienteCorridaLogros = (desde: Date): Date => siguienteHoraLima(desde, 0, 30, false);
