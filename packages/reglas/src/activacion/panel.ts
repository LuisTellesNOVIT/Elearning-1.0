/**
 * Panel de activación del admin de la empresa (HU-A14 #78; DF §5.14; RN-ACT-04, RN-ACT-09 a
 * RN-ACT-16): estado de cada trabajador de la planilla, plazos de las solicitudes de acceso, modo
 * charla, transiciones de 08 y los mensajes que la empresa comparte con su equipo. Los usa la API
 * (los aplica) y la web (los muestra).
 */

import { marcaPorClave } from '../marcas/index.js';
import { enUltimos12Meses } from './activacion-pct.js';
import { diaDeLima } from './poliza.js';

/** Mensajes exactos de 06 y los que propone HU-A14 donde la especificación no da el texto. */
export const MENSAJES_PANEL = {
  /** RN-ACT-12 (422). */
  fueraDePlanilla: 'No está en tu planilla SCTR. Pídele que solicite acceso desde el QR.',
  /** 08 · charla: abierta → cerrada exige al menos un asistente (texto del prototipo). */
  charlaSinAsistentes: 'Agrega al menos un asistente.',
  /** RN-ACT-12: el mismo documento dos veces en la charla. */
  asistenteRepetido: 'Ese documento ya está en la lista.',
  /** RN-ACT-12: duración fuera de 5 a 240 minutos. */
  duracionCharla: 'La duración debe estar entre 5 y 240 minutos.',
  temaCharla: 'Escribe el tema de la charla (hasta 200 caracteres).',
  capacitadorCharla: 'Escribe el nombre del capacitador (hasta 120 caracteres).',
  /** 08 · charla: una transición no listada (409 TRANSICION_INVALIDA). */
  charlaNoAbierta: 'La charla ya está cerrada o anulada.',
  /** 08 · charla: anulada no admite la lista firmada. */
  charlaAnulada: 'La charla está anulada.',
  /** RN-ACT-12 (P-119 #218): lista firmada. */
  listaFirmadaTipo: 'Adjunta la lista firmada en PDF, JPG o PNG.',
  listaFirmadaPeso: 'El archivo supera el máximo de 10 MB.',
  /** RN-ACT-12 (P-150 #303): en Vercel, hasta que la subida directa a Blob llegue con #98. */
  listaFirmadaPesoVercel: 'El archivo supera el máximo de 4,5 MB.',
  /** RN-ACT-04: desbloquear lo que no está bloqueado (409 TRANSICION_INVALIDA). */
  noBloqueada: 'La activación de este trabajador no está bloqueada.',
  /** 08 · solicitud_acceso: aprobar o rechazar una ya resuelta (409 TRANSICION_INVALIDA). */
  solicitudResuelta: 'Esta solicitud ya fue resuelta.',
  /** RN-ACT-09: la solicitud venció a los 7 días (409 TRANSICION_INVALIDA). */
  solicitudVencida: 'Esta solicitud venció. La persona puede enviar una nueva desde el QR.',
  /** RN-ACT-10: el documento ya tiene cuenta en la empresa (409 CONFLICTO). */
  documentoConCuenta: 'Esta persona ya tiene una cuenta en tu empresa.',
  /** RN-ACT-05 al aprobar (409 CORREO_LIMITE, P-124 #224). */
  correoLimiteAprobar:
    'El correo de esta solicitud ya está en 2 cuentas. La solicitud sigue pendiente.',
  /** RN-ACT-10: motivo de rechazo de más de 200 caracteres (VARCHAR(200)). */
  motivoLargo: 'El motivo puede tener hasta 200 caracteres.',
  /** RN-ACT-15: reenviar el enlace a quien ya activó su cuenta (409 CONFLICTO). */
  yaActivado: 'Este trabajador ya activó su cuenta.',
  /** AA y SA eligen la empresa (como el reporte de avance, P-99 #197). */
  elegirEmpresa: 'Elige la empresa.',
  /** Sin póliza vigente no hay planilla que mostrar. */
  sinPoliza: 'Tu empresa no tiene una póliza SCTR vigente.',
} as const;

/** Correo de ayuda que muestran la pantalla del trabajador, el kit y el afiche (prototipo). */
export const CORREO_AYUDA_ACTIVACION = 'ayuda.escuela@fesegurosperu.com';
/** Correo de ayuda de la marca; nulo si la ayuda la da la empresa (T-178 #634). */
export const correoAyudaDe = (marca?: string | null): string | null => {
  const propio = marcaPorClave(marca).activacion;
  return propio === undefined ? CORREO_AYUDA_ACTIVACION : propio.ayuda;
};

/** Límites de RN-ACT-09, RN-ACT-12 y P-119 (#218). */
export const LIMITES_PANEL = {
  /** RN-ACT-09: recordatorio al admin a las 48 horas. */
  recordatorioSolicitudMs: 48 * 3_600_000,
  /** RN-ACT-09: la solicitud vence a los 7 días. */
  vencimientoSolicitudMs: 7 * 86_400_000,
  duracionMinima: 5,
  duracionMaxima: 240,
  temaMaximo: 200,
  capacitadorMaximo: 120,
  motivoMaximo: 200,
  /** P-119 (#218): PDF o foto de hasta 10 MB. */
  listaFirmadaBytes: 10 * 1024 * 1024,
  /**
   * P-150 (#303): Vercel corta el cuerpo de la solicitud en 4,5 MB sin pasar por la API. Hasta #98,
   * la pantalla y la API rechazan antes lo que pase de 4,5 MB con 413 ARCHIVO_GRANDE.
   */
  listaFirmadaBytesVercel: 4_500_000,
} as const;

/** Límite de la lista firmada y su mensaje según dónde corre (RN-ACT-12, P-150 #303). */
export function limiteListaFirmada(enVercel: boolean): { bytes: number; mensaje: string } {
  return enVercel
    ? {
        bytes: LIMITES_PANEL.listaFirmadaBytesVercel,
        mensaje: MENSAJES_PANEL.listaFirmadaPesoVercel,
      }
    : { bytes: LIMITES_PANEL.listaFirmadaBytes, mensaje: MENSAJES_PANEL.listaFirmadaPeso };
}

/** Tipos de la lista firmada (P-119 #218). */
export const TIPOS_LISTA_FIRMADA = ['application/pdf', 'image/jpeg', 'image/png'] as const;

// ── Estado de cada trabajador de la planilla (pestaña Trabajadores) ─────────────

/**
 * Filtros de la pestaña Trabajadores (DF §5.14): sin activar, en curso, aprobados y charla. «bloqueado»
 * es un sin activar cuya activación está bloqueada por RN-ACT-04: la fila ofrece «Desbloquear».
 */
export const ESTADOS_TRABAJADOR_ACTIVACION = [
  'sin_activar',
  'bloqueado',
  'charla',
  'en_curso',
  'aprobado',
] as const;
export type EstadoTrabajadorActivacion = (typeof ESTADOS_TRABAJADOR_ACTIVACION)[number];

export const ETIQUETAS_ESTADO_TRABAJADOR: Readonly<Record<EstadoTrabajadorActivacion, string>> = {
  sin_activar: 'Sin activar',
  bloqueado: 'Bloqueado (intentos)',
  charla: 'Registrado en charla',
  en_curso: 'Activado · en curso',
  aprobado: 'Inducción aprobada',
};

export interface DatosEstadoTrabajador {
  usuario_estado: 'pre_matriculado' | 'invitado' | 'activo' | 'bloqueado' | 'inactivo';
  /** activacion.paso y bloqueado_hasta; null si nunca abrió el enlace. */
  activacion: { paso: string; bloqueado_hasta: Date | null } | null;
  /** Fechas de las charlas cerradas a las que asistió. */
  charlas: readonly Date[];
  /** ¿Aprobó el curso base de la aseguradora (matrícula aprobada)? */
  curso_base_aprobado: boolean;
}

/** ¿La activación está bloqueada ahora por RN-ACT-04 (3 apellidos incorrectos o «No soy yo»)? */
export function activacionBloqueada(
  a: { paso: string; bloqueado_hasta: Date | null } | null,
  ahora: Date,
): boolean {
  if (a === null || a.paso === 'completada') return false;
  return a.bloqueado_hasta !== null && a.bloqueado_hasta > ahora;
}

/**
 * Estado del trabajador en el panel (RN-ACT-13): activado (usuario activo o bloqueado por el login)
 * → aprobado si aprobó el curso base, si no en curso; sin activar con una charla cerrada en los
 * últimos 12 meses → charla; si no, bloqueado (RN-ACT-04) o sin activar.
 */
export function estadoTrabajadorActivacion(
  d: DatosEstadoTrabajador,
  ahora: Date,
): EstadoTrabajadorActivacion {
  if (d.usuario_estado === 'activo' || d.usuario_estado === 'bloqueado') {
    return d.curso_base_aprobado ? 'aprobado' : 'en_curso';
  }
  const hoy = diaDeLima(ahora);
  if (d.charlas.some((f) => enUltimos12Meses(f, hoy))) return 'charla';
  return activacionBloqueada(d.activacion, ahora) ? 'bloqueado' : 'sin_activar';
}

/** ¿El estado cuenta en el % de activación (RN-ACT-13)? */
export const cuentaEnActivacion = (e: EstadoTrabajadorActivacion): boolean =>
  e === 'charla' || e === 'en_curso' || e === 'aprobado';

/** Filtro «sin activar» de la pestaña: incluye a los bloqueados (prototipo). */
export function coincideFiltroEstado(
  estado: EstadoTrabajadorActivacion,
  filtro: EstadoTrabajadorActivacion | undefined,
): boolean {
  if (filtro === undefined) return true;
  if (filtro === 'sin_activar') return estado === 'sin_activar' || estado === 'bloqueado';
  return estado === filtro;
}

// ── Solicitudes de acceso (RN-ACT-09, RN-ACT-10; 08 · solicitud_acceso) ─────────

export type EstadoSolicitud = 'pendiente' | 'aprobada' | 'rechazada' | 'vencida';

const TRANSICIONES_SOLICITUD: Readonly<Record<EstadoSolicitud, readonly EstadoSolicitud[]>> = {
  pendiente: ['aprobada', 'rechazada', 'vencida'],
  aprobada: [],
  rechazada: [],
  vencida: [],
};

/** 08 · solicitud_acceso: ¿está listada la transición? */
export function transicionSolicitudValida(de: EstadoSolicitud, a: EstadoSolicitud): boolean {
  return TRANSICIONES_SOLICITUD[de].includes(a);
}

/** RN-ACT-09: ¿la solicitud pendiente ya venció (7 días desde que se creó)? */
export const solicitudVencida = (creadoEn: Date, ahora: Date): boolean =>
  ahora.getTime() - creadoEn.getTime() >= LIMITES_PANEL.vencimientoSolicitudMs;

/** RN-ACT-09: ¿toca el recordatorio de las 48 horas (y aún no venció)? */
export const tocaRecordatorioSolicitud = (creadoEn: Date, ahora: Date): boolean =>
  ahora.getTime() - creadoEn.getTime() >= LIMITES_PANEL.recordatorioSolicitudMs &&
  !solicitudVencida(creadoEn, ahora);

/** Fecha en que vence la solicitud (RN-ACT-09). */
export const venceSolicitud = (creadoEn: Date): Date =>
  new Date(creadoEn.getTime() + LIMITES_PANEL.vencimientoSolicitudMs);

// ── Charla (RN-ACT-12; 08 · charla) ─────────────────────────────────────────────

export type EstadoCharla = 'abierta' | 'cerrada' | 'anulada';

const TRANSICIONES_CHARLA: Readonly<Record<EstadoCharla, readonly EstadoCharla[]>> = {
  abierta: ['cerrada', 'anulada'],
  cerrada: [],
  anulada: [],
};

/** 08 · charla: ¿está listada la transición? */
export function transicionCharlaValida(de: EstadoCharla, a: EstadoCharla): boolean {
  return TRANSICIONES_CHARLA[de].includes(a);
}

/** 05 · charla_tipo (decisión #40, RM 050-2013-TR). */
export const TIPOS_CHARLA = ['induccion', 'capacitacion', 'entrenamiento', 'simulacro'] as const;
export type TipoCharla = (typeof TIPOS_CHARLA)[number];

export const ETIQUETAS_TIPO_CHARLA: Readonly<Record<TipoCharla, string>> = {
  induccion: 'Inducción',
  capacitacion: 'Capacitación',
  entrenamiento: 'Entrenamiento',
  simulacro: 'Simulacro',
};

/** RN-ACT-12: las horas del registro salen de duracion_min («0.75 h»). */
export function horasDeCharla(duracionMin: number): string {
  const horas = Math.round((duracionMin / 60) * 100) / 100;
  return `${horas.toLocaleString('en-US', { maximumFractionDigits: 2 })} h`;
}

// ── Mensajes que la empresa comparte con su equipo (RN-ACT-15, RN-ACT-16) ───────

/** Enlace con el canal de origen (P-123 #222): `…/a/ANDINA?o=enlace_empresa`. */
export function enlaceConCanal(
  url: string,
  canal: 'qr_constancia' | 'enlace_empresa' | 'afiche',
): string {
  return `${url}${url.includes('?') ? '&' : '?'}o=${canal}`;
}

/**
 * RN-ACT-16: mensaje del Kit de arranque para el grupo de la obra (prototipo «Kit de arranque»). La
 * empresa lo reenvía desde su propio WhatsApp; la plataforma no lo envía por WhatsApp (CP-ACT-16).
 */
export function mensajeKit(d: {
  empresa: string;
  enlace: string;
  curso: string | null;
  /** `aseguradora.clave` (T-178 #634). */
  marca?: string | null;
}): string {
  const ayuda = correoAyudaDe(d.marca);
  return [
    `👷 ¡Atención equipo de ${d.empresa}!`,
    `Ya tenemos nuestra capacitación de seguridad con ${marcaPorClave(d.marca).nombre}. Es gratis y la haces desde tu celular.`,
    '',
    `1️⃣ Entra aquí: ${d.enlace}`,
    '2️⃣ Escribe tu DNI y sigue los pasos (1 minuto)',
    `3️⃣ Empieza por ${d.curso ?? 'tu primer curso'}`,
    '',
    ayuda === null
      ? '¿Dudas? Pregunta a la persona encargada en tu empresa 🙌'
      : `¿Dudas? Escribe a ${ayuda} 🙌`,
  ].join('\n');
}

/**
 * RN-ACT-15: recordatorio listo para reenviar a los pendientes («Copiar recordatorio» del panel y
 * correo del lunes). Texto del prototipo.
 */
export function mensajeRecordatorio(pendientes: number, enlace: string): string {
  const quienes = pendientes === 1 ? '1 compañero' : `${pendientes} compañeros`;
  return `Equipo, todavía faltan ${quienes} por activar su capacitación SST. Entra a ${enlace} con tu DNI. ¡Toma 1 minuto!`;
}

/**
 * Cuerpo variable del correo de los lunes (RN-ACT-15, P-150 #303): cuántos faltan y el mensaje listo
 * para reenviar; al 100 %, solo «¡Todo tu equipo está activado!» (sin «Faltan 0»).
 */
export function mensajeSeguimiento(pendientes: number, enlace: string): string {
  if (pendientes <= 0) return '¡Todo tu equipo está activado!';
  return [
    `Faltan ${String(pendientes)}.`,
    '',
    'Mensaje listo para reenviar a los que faltan:',
    mensajeRecordatorio(pendientes, enlace),
  ].join('\n');
}

/** Texto del sello en el panel (prototipo). */
export function textoSello(otorgado: boolean, faltan: number): string {
  if (otorgado) return '¡Obtuviste el sello «Capacitación SST al día»!';
  return faltan === 1
    ? 'Te falta 1 trabajador para el sello'
    : `Te faltan ${faltan} trabajadores para el sello`;
}

/**
 * Trabajadores que faltan para llegar al 80 % (RN-ACT-14), con el mismo redondeo a entero del %
 * (RN-ACT-13).
 */
export function faltanParaSello(activados: number, total: number, umbral = 80): number {
  if (total <= 0) return 0;
  let necesarios = activados;
  while (necesarios < total && Math.round((necesarios / total) * 100) < umbral) necesarios++;
  return necesarios - activados;
}

/** RN-ACT-14: aclaración obligatoria del reporte de cumplimiento. */
export const ACLARACION_SELLO =
  'El sello «Capacitación SST al día» se otorga cuando al menos el 80 % de los trabajadores de la planilla SCTR vigente activó su cuenta o fue registrado en charla. Es un reconocimiento de FeSeguros, no una certificación de SUNAFIL.';

/** RN-ACT-14, P-119 (#218): marca de la charla sin lista firmada en el reporte. */
export const SIN_LISTA_FIRMADA = 'Sin lista firmada';

const HORA_MS = 60 * 60 * 1000;
const DIA_PANEL_MS = 24 * HORA_MS;

/**
 * RN-ACT-13: corrida diaria de las 02:00 de Lima (07:00 UTC; Lima no tiene horario de verano). La
 * siguiente después de `desde`.
 */
export function siguienteCorridaActivacion(desde: Date): Date {
  const hoy = Date.UTC(desde.getUTCFullYear(), desde.getUTCMonth(), desde.getUTCDate(), 7, 0);
  return new Date(hoy > desde.getTime() ? hoy : hoy + DIA_PANEL_MS);
}

/** RN-ACT-15: el seguimiento de los lunes a las 08:00 de Lima (13:00 UTC). El siguiente después de `desde`. */
export function siguienteSeguimiento(desde: Date): Date {
  const base = Date.UTC(desde.getUTCFullYear(), desde.getUTCMonth(), desde.getUTCDate(), 13, 0);
  const dia = new Date(base).getUTCDay();
  let cuando = base + ((1 - dia + 7) % 7) * DIA_PANEL_MS;
  if (cuando <= desde.getTime()) cuando += 7 * DIA_PANEL_MS;
  return new Date(cuando);
}

/** Lunes (día de Lima, AAAA-MM-DD) de la semana de `ahora`: clave del seguimiento semanal. */
export function lunesDeLima(ahora: Date): string {
  const lima = new Date(ahora.getTime() - 5 * HORA_MS);
  const dia = lima.getUTCDay();
  const lunes = new Date(lima.getTime() - ((dia + 6) % 7) * DIA_PANEL_MS);
  return lunes.toISOString().slice(0, 10);
}
