/**
 * Automatizaciones de recordatorio (HU-A08 #81; DF §5.8; 03 §4.10 automatizacion). Reglas «cuando
 * pasa X, enviar Y» con las respuestas aprobadas de P-112 (#211) y P-113 (#212):
 *
 * - Cada evento tiene su significado y sus días (0 a 90; de 1 a 90 en curso_por_vencer,
 *   certificado_por_vencer e inactividad). Fuera de rango, 422.
 * - El destinatario es el trabajador activo de la matrícula o del certificado.
 * - Cada automatización envía como máximo un mensaje por matrícula o certificado.
 * - El admin elige un mensaje del catálogo del evento (plantillas `automatizacion_<evento>`), no un
 *   canal ni un texto propio: el canal lo decide RN-NOT-01 en cada envío.
 *
 * Funciones puras: la API (apps/api/src/notificaciones/automatizaciones) las usa en el editor y en la
 * evaluación diaria de las 07:00 de Lima.
 */
import { fechaDeLima } from '../certificacion/certificado.js';
import { enmascararCelular, enmascararDestinoCorreo } from '../integraciones/integraciones.js';

export type EventoAutomatizacion =
  | 'matricula_creada'
  | 'curso_por_vencer'
  | 'certificado_por_vencer'
  | 'inactividad'
  | 'curso_desaprobado';

/** Orden del enum evento_automatizacion (05). */
export const EVENTOS_AUTOMATIZACION: readonly EventoAutomatizacion[] = [
  'matricula_creada',
  'curso_por_vencer',
  'certificado_por_vencer',
  'inactividad',
  'curso_desaprobado',
];

/** Texto del evento en la pantalla («Cuando …»). */
export const ETIQUETA_EVENTO: Readonly<Record<EventoAutomatizacion, string>> = {
  matricula_creada: 'Matrícula creada',
  curso_por_vencer: 'Curso por vencer',
  certificado_por_vencer: 'Certificado por vencer',
  inactividad: 'Inactividad',
  curso_desaprobado: 'Curso desaprobado',
};

/** P-112 (#211): eventos en los que los días son obligatorios, de 1 a 90. */
export const EVENTOS_CON_DIAS_OBLIGATORIOS: ReadonlySet<EventoAutomatizacion> = new Set([
  'curso_por_vencer',
  'certificado_por_vencer',
  'inactividad',
]);

export const LIMITES_AUTOMATIZACION = {
  /** automatizacion.nombre es VARCHAR(100). */
  nombre: 100,
  diasMin: 0,
  diasMax: 90,
} as const;

export const MENSAJES_AUTOMATIZACION = {
  nombreRequerido: 'Escribe el nombre de la automatización.',
  nombreLargo: `El nombre admite hasta ${LIMITES_AUTOMATIZACION.nombre} caracteres.`,
  diasRequeridos: 'Indica los días: de 1 a 90.',
  diasRango: 'Los días van de 0 a 90.',
  diasObligatoriosRango: 'Los días van de 1 a 90.',
  mensajeDeOtroEvento: 'Elige un mensaje del catálogo de este evento.',
  eligeEmpresa: 'Elige la empresa.',
} as const;

export interface ErrorAutomatizacion {
  campo: 'nombre' | 'dias' | 'plantilla_id';
  mensaje: string;
}

/**
 * P-112 (#211): valida el nombre y los días de una automatización. `dias` nulo o ausente vale 0 en
 * matricula_creada y curso_desaprobado («en el momento»); en los demás eventos es obligatorio.
 */
export function validarAutomatizacion(d: {
  nombre: string;
  evento: EventoAutomatizacion;
  dias: number | null | undefined;
}): ErrorAutomatizacion[] {
  const errores: ErrorAutomatizacion[] = [];
  const nombre = d.nombre.trim();
  if (nombre === '')
    errores.push({ campo: 'nombre', mensaje: MENSAJES_AUTOMATIZACION.nombreRequerido });
  else if (nombre.length > LIMITES_AUTOMATIZACION.nombre) {
    errores.push({ campo: 'nombre', mensaje: MENSAJES_AUTOMATIZACION.nombreLargo });
  }
  const obligatorios = EVENTOS_CON_DIAS_OBLIGATORIOS.has(d.evento);
  if (d.dias === null || d.dias === undefined) {
    if (obligatorios)
      errores.push({ campo: 'dias', mensaje: MENSAJES_AUTOMATIZACION.diasRequeridos });
  } else if (
    !Number.isInteger(d.dias) ||
    d.dias < (obligatorios ? 1 : LIMITES_AUTOMATIZACION.diasMin) ||
    d.dias > LIMITES_AUTOMATIZACION.diasMax
  ) {
    errores.push({
      campo: 'dias',
      mensaje: obligatorios
        ? MENSAJES_AUTOMATIZACION.diasObligatoriosRango
        : MENSAJES_AUTOMATIZACION.diasRango,
    });
  }
  return errores;
}

/** Días que se guardan: 0 cuando el evento no los exige y no se indicaron. */
export const diasNormalizados = (
  evento: EventoAutomatizacion,
  dias: number | null | undefined,
): number | null => dias ?? (EVENTOS_CON_DIAS_OBLIGATORIOS.has(evento) ? null : 0);

/** Prefijo de las claves del catálogo de un evento (semilla de la etapa 3, T-25 #223). */
export const claveCatalogo = (evento: EventoAutomatizacion): string => `automatizacion_${evento}`;

/**
 * P-113 (#212): ¿la plantilla es un mensaje del catálogo del evento? La clave es
 * `automatizacion_<evento>` o una variante `automatizacion_<evento>_<nombre>`.
 */
export function esDelCatalogo(clave: string, evento: EventoAutomatizacion): boolean {
  const base = claveCatalogo(evento);
  return clave === base || clave.startsWith(`${base}_`);
}

/** Evento del catálogo al que pertenece una clave, o null si no es de automatizaciones. */
export function eventoDeClave(clave: string): EventoAutomatizacion | null {
  // Los más largos primero: ninguna clave de un evento es prefijo de otra, pero así no depende de ello.
  const ordenados = [...EVENTOS_AUTOMATIZACION].sort((a, b) => b.length - a.length);
  return ordenados.find((e) => esDelCatalogo(clave, e)) ?? null;
}

const DIA_MS = 86_400_000;

/** Días calendario de Lima entre dos instantes (o fechas DATE): hasta − desde. */
export function diasDeLima(desde: Date, hasta: Date): number {
  return Math.round((fechaDeLima(hasta).getTime() - fechaDeLima(desde).getTime()) / DIA_MS);
}

/** Días calendario entre una fecha DATE (medianoche UTC) y el día de Lima de `ahora`. */
const diasHastaFecha = (fecha: Date, ahora: Date): number =>
  Math.round(
    (Date.UTC(fecha.getUTCFullYear(), fecha.getUTCMonth(), fecha.getUTCDate()) -
      fechaDeLima(ahora).getTime()) /
      DIA_MS,
  );

/** Estados de la matrícula en que siguen matricula_creada e inactividad (P-112). */
export const ESTADOS_EN_MARCHA: readonly string[] = ['no_iniciado', 'en_curso'];

/** Estados en que la matrícula ya no espera un recordatorio de curso_por_vencer. */
const ESTADOS_SIN_RECORDATORIO_DE_PLAZO: ReadonlySet<string> = new Set([
  'aprobado',
  'vencido',
  'cerrado',
]);

/** Lo que la evaluación necesita de la matrícula o del certificado candidato. */
export interface CandidatoAutomatizacion {
  /** Estado de la matrícula (o del certificado en certificado_por_vencer). */
  estado: string;
  /** matricula.creado_en. */
  creado_en?: Date;
  /** matricula.fecha_limite (DATE). */
  fecha_limite?: Date | null;
  /** certificado.vence_en (DATE). */
  vence_en?: Date | null;
  /** Último progreso_leccion.actualizado_en de la matrícula, o null si no empezó. */
  ultimo_avance?: Date | null;
  /** Cuándo pasó a desaprobado (el envío del último intento). */
  desaprobado_en?: Date | null;
  /** Hay un certificado más nuevo del mismo curso (certificado_por_vencer). */
  renovado?: boolean;
}

/**
 * P-112 (#211), punto 1: ¿la automatización se dispara hoy para este candidato?
 *
 * | Evento | Se dispara |
 * | --- | --- |
 * | matricula_creada | `dias` después de crear la matrícula, si sigue no_iniciado o en_curso |
 * | curso_por_vencer | desde `dias` antes de la fecha límite hasta ese día, si no está aprobada |
 * | certificado_por_vencer | desde `dias` antes de vence_en hasta ese día, si no hay uno nuevo |
 * | inactividad | `dias` sin avance (o desde la creación si no empezó), en no_iniciado o en_curso |
 * | curso_desaprobado | `dias` después de pasar a desaprobado |
 *
 * Los días se cuentan en días calendario de Lima. Lo que ocurre por un hecho (la matrícula creada y
 * el desaprobado) solo cuenta si pasó cuando la automatización ya existía: una automatización nueva
 * no le da la bienvenida a matrículas antiguas. `creada_en` es automatizacion.creado_en.
 *
 * T-135 (#562): `vigente_desde` (automatizacion.vigente_desde) es el día en que la automatización de
 * base se creó o se volvió a activar, y reemplaza a `creada_en`. Con él, la inactividad solo cuenta a
 * quien cumple los días desde esa fecha: quien ya llevaba más tiempo parado no recibe un correo de
 * golpe el día en que se enciende.
 */
export function seDispara(
  evento: EventoAutomatizacion,
  dias: number | null,
  c: CandidatoAutomatizacion,
  creada_en: Date,
  ahora: Date,
  vigente_desde: Date | null = null,
): boolean {
  const d = dias ?? 0;
  const inicio = vigente_desde ?? creada_en;
  switch (evento) {
    case 'matricula_creada':
      return (
        c.creado_en !== undefined &&
        ESTADOS_EN_MARCHA.includes(c.estado) &&
        c.creado_en.getTime() >= inicio.getTime() &&
        diasDeLima(c.creado_en, ahora) >= d
      );
    case 'curso_por_vencer': {
      if (c.fecha_limite == null || ESTADOS_SIN_RECORDATORIO_DE_PLAZO.has(c.estado)) return false;
      const faltan = diasHastaFecha(c.fecha_limite, ahora);
      return faltan >= 0 && faltan <= d;
    }
    case 'certificado_por_vencer': {
      if (c.vence_en == null || c.renovado === true) return false;
      if (c.estado !== 'vigente' && c.estado !== 'por_vencer') return false;
      const faltan = diasHastaFecha(c.vence_en, ahora);
      return faltan >= 0 && faltan <= d;
    }
    case 'inactividad': {
      const desde = c.ultimo_avance ?? c.creado_en;
      return (
        desde !== undefined &&
        ESTADOS_EN_MARCHA.includes(c.estado) &&
        diasDeLima(desde, ahora) >= d &&
        (vigente_desde === null || diasDeLima(desde, vigente_desde) <= d)
      );
    }
    case 'curso_desaprobado':
      return (
        c.estado === 'desaprobado' &&
        c.desaprobado_en != null &&
        c.desaprobado_en.getTime() >= inicio.getTime() &&
        diasDeLima(c.desaprobado_en, ahora) >= d
      );
  }
}

/** Texto «Cuando …» de la lista y de la vista previa. */
export function textoCuando(evento: EventoAutomatizacion, dias: number | null): string {
  const d = dias ?? 0;
  const enDias = d === 1 ? '1 día' : `${String(d)} días`;
  const faltan = d === 1 ? 'falta' : 'faltan';
  switch (evento) {
    case 'matricula_creada':
      return d === 0 ? 'se crea una matrícula' : `pasan ${enDias} desde que se creó la matrícula`;
    case 'curso_por_vencer':
      return `${faltan} ${enDias} para la fecha límite del curso`;
    case 'certificado_por_vencer':
      return `${faltan} ${enDias} para que venza el certificado`;
    case 'inactividad':
      return `el trabajador pasa ${enDias} sin avanzar en su curso`;
    case 'curso_desaprobado':
      return d === 0
        ? 'el trabajador desaprueba un curso'
        : `pasan ${enDias} desde que el trabajador desaprobó un curso`;
  }
}

/**
 * Bitácora de envíos (GET /envios): destino enmascarado con las mismas reglas de la actividad de las
 * integraciones: «no•••@andina.pe» y «+51 987 *** 321».
 */
export function enmascararDestino(canal: 'correo' | 'whatsapp', destino: string): string {
  return canal === 'whatsapp' ? enmascararCelular(destino) : enmascararDestinoCorreo(destino);
}
