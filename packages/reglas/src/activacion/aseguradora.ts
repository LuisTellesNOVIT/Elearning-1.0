/**
 * Activación vista por la aseguradora (HU-S05 #79): inclusión SCTR (RN-ACT-11, 08 · Inclusión SCTR,
 * P-120 #219) y «sin arranque» (RN-ACT-15, decisión #41). Los detalles que la especificación no
 * fijaba siguen la propuesta de P-149 (#295).
 */

import type { ErrorDeRegla } from '../resultado.js';
import { diaUtc } from './poliza.js';

// ── Inclusión SCTR (RN-ACT-11) ───────────────────────────────────────────────

export type EstadoInclusion =
  'no_aplica' | 'pendiente' | 'enviada_emifast' | 'incluido' | 'descartado';

/** 08 · Inclusión SCTR (`solicitud_acceso.inclusion_sctr`). Una descartada no vuelve a pendiente. */
const TRANSICIONES_INCLUSION: Readonly<Record<EstadoInclusion, readonly EstadoInclusion[]>> = {
  no_aplica: ['pendiente'],
  pendiente: ['enviada_emifast', 'incluido', 'descartado'],
  enviada_emifast: ['incluido', 'descartado'],
  descartado: ['incluido'],
  incluido: [],
};

/** 08 · Inclusión SCTR: ¿está listada la transición? Las demás responden 409 TRANSICION_INVALIDA. */
export function transicionInclusionValida(de: EstadoInclusion, a: EstadoInclusion): boolean {
  return TRANSICIONES_INCLUSION[de].includes(a);
}

/** Inclusiones que muestra la alerta «fuera de planilla» y que cuentan en la columna «Fuera». */
export const INCLUSIONES_ABIERTAS: readonly EstadoInclusion[] = ['pendiente', 'enviada_emifast'];

/** Máximo de inclusiones por envío a Emifast (P-149 #295). */
export const MAX_INCLUSIONES_POR_ENVIO = 500;

export const MOTIVO_DESCARTE_MIN = 3;
export const MOTIVO_DESCARTE_MAX = 200;

export const MENSAJES_INCLUSION = {
  motivo: `Escribe el motivo del descarte (${MOTIVO_DESCARTE_MIN} a ${MOTIVO_DESCARTE_MAX} caracteres).`,
  noPendiente: 'Esta inclusión ya no está pendiente. Actualiza la lista.',
  noDescartable: 'Esta inclusión ya no se puede descartar. Actualiza la lista.',
  sinSeleccion: 'Elige al menos una inclusión.',
  demasiadas: `Elige como máximo ${MAX_INCLUSIONES_POR_ENVIO} inclusiones por envío.`,
} as const;

/** RN-ACT-11 (P-149 #295): el motivo del descarte es obligatorio, de 3 a 200 caracteres. */
export function validarMotivoDescarte(motivo: unknown): ErrorDeRegla | null {
  const texto = typeof motivo === 'string' ? motivo.trim() : '';
  if (texto.length < MOTIVO_DESCARTE_MIN || texto.length > MOTIVO_DESCARTE_MAX) {
    return { regla: 'RN-ACT-11', codigo: 'VALIDACION', mensaje: MENSAJES_INCLUSION.motivo };
  }
  return null;
}

// ── Estado de la empresa y «sin arranque» (RN-ACT-15) ────────────────────────

/** RN-ACT-15: menos de este % a los 7 días de emitida la póliza es «sin arranque». */
export const UMBRAL_SIN_ARRANQUE = 15;
/** RN-ACT-15: días desde la emisión de la póliza. */
export const DIAS_SIN_ARRANQUE = 7;

export type EstadoActivacionEmpresa = 'con_sello' | 'en_curso' | 'sin_arranque';

export const ETIQUETA_ESTADO_EMPRESA: Readonly<Record<EstadoActivacionEmpresa, string>> = {
  con_sello: 'Con sello',
  en_curso: 'En curso',
  sin_arranque: 'Sin arranque',
};

/** Decisión #41: la fecha de emisión es `emitida_en`; si Emifast no la envió, `vigencia_desde`. */
export function fechaEmision(p: { emitida_en: Date | null; vigencia_desde: Date }): Date {
  return p.emitida_en ?? p.vigencia_desde;
}

/** Días enteros desde la emisión hasta `hoy` (fecha de Lima). Negativo si aún no se emite. */
export function diasDesdeEmision(
  p: { emitida_en: Date | null; vigencia_desde: Date },
  hoy: Date,
): number {
  return diaUtc(hoy) - diaUtc(fechaEmision(p));
}

/**
 * RN-ACT-15: la empresa está «sin arranque» si pasaron 7 días o más desde la emisión de la póliza y
 * la activación (RN-ACT-13) es menor al 15 %.
 */
export function esSinArranque(d: {
  poliza: { emitida_en: Date | null; vigencia_desde: Date };
  porcentaje: number;
  hoy: Date;
}): boolean {
  return (
    diasDesdeEmision(d.poliza, d.hoy) >= DIAS_SIN_ARRANQUE && d.porcentaje < UMBRAL_SIN_ARRANQUE
  );
}

/**
 * Estado de la fila en «Activación por empresa» (P-149 #295): «Con sello» si el sello de la póliza
 * vigente está otorgado (RN-ACT-14, decisión #35); «Sin arranque» según RN-ACT-15; si no, «En curso».
 */
export function estadoActivacionEmpresa(d: {
  poliza: { emitida_en: Date | null; vigencia_desde: Date };
  porcentaje: number;
  sello: 'en_progreso' | 'otorgado' | 'perdido' | null;
  hoy: Date;
}): EstadoActivacionEmpresa {
  if (d.sello === 'otorgado') return 'con_sello';
  if (esSinArranque(d)) return 'sin_arranque';
  return 'en_curso';
}
