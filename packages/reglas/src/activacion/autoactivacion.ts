/**
 * Autoactivación por DNI (HU-T14 #77; RN-ACT-02 a RN-ACT-10): mensajes, límites, canal de origen,
 * política de privacidad y primer curso. Los usa la API (los aplica) y la web (los muestra).
 */

import { MENSAJE_POLIZA_NO_VIGENTE } from './poliza.js';

/** Mensajes exactos de 06 (RN-ACT-02 a RN-ACT-10) y de las respuestas P-123 (#222) y P-124 (#224). */
export const MENSAJES_ACTIVACION = {
  /** RN-ACT-02 (410). */
  polizaNoVigente: MENSAJE_POLIZA_NO_VIGENTE,
  /** RN-ACT-03 (429). */
  demasiadasBusquedas: 'Demasiados intentos. Espera unos minutos.',
  /** RN-ACT-03 (202, decisión #111). */
  enlaceReenviado:
    'Si tus datos son correctos, te enviamos el enlace a tu correo. Revisa también Spam.',
  /** RN-ACT-03 (429 LIMITE, decisión #111). */
  limiteEnlaces: 'Ya pediste 3 enlaces. Espera una hora.',
  /** RN-ACT-04 (423). La 06 no da el texto: lo propone HU-T14 con el prototipo. */
  activacionBloqueada:
    'Bloqueamos la activación de este documento por 30 minutos y avisamos a tu empresa.',
  /** RN-ACT-04: «No soy yo». */
  noSoyYo:
    'Detuvimos la activación y avisamos a tu empresa. Si eres tú, pide ayuda a tu supervisor.',
  /** RN-ACT-05 (409 CORREO_LIMITE en la autoactivación). */
  correoLimite:
    'Este correo ya activó 2 cuentas. Usa tu propio correo o pide a tu supervisor el modo charla.',
  /** RN-ACT-06 (401). */
  codigoIncorrecto: 'Código incorrecto. Revisa tu correo (también Spam).',
  /** RN-ACT-06 (401): el código pasó sus 10 minutos (T-138 #569). */
  codigoVencido: 'El código venció. Pide uno nuevo.',
  /** RN-ACT-06 y RN-ACT-07 (429 LIMITE). */
  limiteCodigos: 'Ya pediste 3 códigos. Espera una hora.',
  /** RN-ACT-07, P-123 (#222): «Olvidé mi PIN» (202). */
  codigoPinEnviado:
    'Si tus datos son correctos, te enviamos un código a tu correo. Revisa también Spam.',
  /** RN-ACT-08 (422 VALIDACION, P-123 #222). */
  privacidadObligatoria: 'Debes aceptar la política de privacidad para continuar.',
  /** RN-ACT-09 (409). */
  solicitudDuplicada: 'Ya tienes una solicitud en revisión.',
  /** RN-ACT-10 y RN-SEG-13 (410 ENLACE_VENCIDO, decisión #111). */
  enlaceAprobadoVencido: 'Este enlace venció. Pide uno nuevo desde el QR de tu empresa.',
  /** Código de enlace que no existe (404). */
  enlaceNoExiste: 'No encontramos este enlace. Revisa el QR o pide el enlace a tu empresa.',
  /** Paso fuera de orden o sesión de activación vencida (409 TRANSICION_INVALIDA). */
  pasoFueraDeOrden: 'Este paso de la activación ya no está disponible. Empieza de nuevo.',
} as const;

/** Límites de RN-ACT-03, RN-ACT-04, RN-ACT-06 y RN-ACT-10. */
export const LIMITES_ACTIVACION = {
  /** RN-ACT-03: búsquedas por IP y dispositivo en la ventana. */
  busquedas: 10,
  ventanaBusquedasMs: 10 * 60_000,
  /** RN-ACT-04. */
  intentosIdentidad: 3,
  bloqueoIdentidadMs: 30 * 60_000,
  /** RN-ACT-06: vigencia del código e intentos por código. */
  vigenciaCodigoMin: 10,
  intentosCodigo: 3,
  /**
   * RN-ACT-06: «máximo 3 reenvíos por hora por DNI». En la activación y en la solicitud el primer
   * código no es un reenvío: salen hasta 4 códigos por hora y el 4.º reenvío responde 429
   * (CP-ACT-07). En «Olvidé mi PIN» cada pedido es un código: el cuarto responde 429 (CP-ACT-27).
   */
  reenviosCodigoPorHora: 3,
  enviosCodigoPorHora: 4,
  codigosPorHora: 3,
  /** RN-ACT-03 y RN-ACT-10 (decisión #111): reenvíos del enlace por hora y su vigencia. */
  enlacesPorHora: 3,
  vigenciaEnlaceMs: 7 * 24 * 60 * 60_000,
  ventanaHoraMs: 60 * 60_000,
} as const;

/** 05 · canal_activacion. */
export const CANALES_ACTIVACION = [
  'qr_constancia',
  'enlace_empresa',
  'afiche',
  'directo',
  'solicitud',
] as const;
export type CanalActivacion = (typeof CANALES_ACTIVACION)[number];

/**
 * RN-ACT-08 (P-123 #222): canal de origen según el parámetro o= del enlace. Sin o= o con otro valor,
 * directo. «solicitud» no se elige con o=: es el del aprobado por solicitud (decisión #111).
 */
export function canalDeOrigen(o: string | null | undefined): CanalActivacion {
  const valor = (o ?? '').trim().toLowerCase();
  return valor === 'qr_constancia' || valor === 'enlace_empresa' || valor === 'afiche'
    ? valor
    : 'directo';
}

/**
 * Política de privacidad (Ley 29733, RN-ACT-08). El texto lo entrega NOVIT (P-123 #222); mientras
 * tanto se usa uno marcado «[BORRADOR]» que no puede publicarse en producción.
 */
export const POLITICA_PRIVACIDAD = {
  version: '1.0',
  borrador: true,
} as const;

export interface MatriculaParaPrimerCurso {
  id: string;
  curso_id: string;
  estado: string;
  fecha_limite: Date | null;
}

/** Matrículas que todavía se pueden llevar (no aprobadas, vencidas ni cerradas). */
const ABIERTAS = new Set(['no_iniciado', 'en_curso', 'completado', 'desaprobado']);

/**
 * RN-ACT-08 (P-123 #222): el primer curso es la matrícula del curso base de la aseguradora (decisión
 * #16) si no está aprobada; si lo está, la matrícula abierta con la fecha_limite más próxima (las que
 * no tienen fecha, al final); si no hay ninguna, null (Inicio).
 */
export function elegirPrimerCurso<M extends MatriculaParaPrimerCurso>(
  matriculas: readonly M[],
  cursoBaseId: string | null,
): M | null {
  const abiertas = matriculas.filter((m) => ABIERTAS.has(m.estado));
  if (cursoBaseId !== null) {
    const base = abiertas.find((m) => m.curso_id === cursoBaseId);
    if (base !== undefined) return base;
  }
  const ordenadas = [...abiertas].sort((a, b) => {
    if (a.fecha_limite === null && b.fecha_limite === null) return 0;
    if (a.fecha_limite === null) return 1;
    if (b.fecha_limite === null) return -1;
    return a.fecha_limite.getTime() - b.fecha_limite.getTime();
  });
  return ordenadas[0] ?? null;
}

/**
 * Pasos de 08 · activacion.paso. Solo estas transiciones existen; cualquier otra responde 409
 * TRANSICION_INVALIDA.
 */
export const PASOS_ACTIVACION = [
  'dni',
  'identidad',
  'correo',
  'codigo',
  'pin',
  'completada',
  'bloqueada',
] as const;
export type PasoActivacion = (typeof PASOS_ACTIVACION)[number];

const TRANSICIONES_ACTIVACION: Readonly<Record<PasoActivacion, readonly PasoActivacion[]>> = {
  dni: ['identidad'],
  identidad: ['correo', 'bloqueada'],
  bloqueada: ['identidad'],
  correo: ['codigo'],
  codigo: ['correo', 'pin'],
  pin: ['completada'],
  completada: [],
};

/** 08 · Activación por DNI: ¿está listada la transición? */
export function transicionActivacionValida(de: PasoActivacion, a: PasoActivacion): boolean {
  return TRANSICIONES_ACTIVACION[de].includes(a);
}
