/**
 * RN-ACT-13 (decisión #34): % de activación de una póliza. Una sola función para el panel de la
 * empresa (HU-A14), la aseguradora (HU-S05) y el job de las 02:00 (sello y «sin arranque»).
 *
 * Numerador: trabajadores de la planilla vigente (baja_en nulo) activados (usuario `activo` o
 * `bloqueado`) más los registrados en una charla cerrada en los últimos 12 meses, sin contar dos
 * veces a nadie. Denominador: poliza_sctr.trabajadores_planilla. Redondeo a entero. Los aprobados
 * por solicitud no están en la planilla hasta su inclusión (RN-ACT-11), así que no cuentan.
 */

import { diaDeLima, diaUtc } from './poliza.js';

export interface TrabajadorEnPlanilla {
  usuario_id: string;
  /** Nulo = sigue en la planilla. */
  baja_en: Date | null;
  usuario_estado: 'pre_matriculado' | 'invitado' | 'activo' | 'bloqueado' | 'inactivo';
}

export interface AsistenciaCharla {
  usuario_id: string;
  charla_estado: 'abierta' | 'cerrada' | 'anulada';
  /** charla.fecha */
  fecha: Date;
}

export interface ResultadoActivacion {
  /** Trabajadores de la planilla vigente activados o en charla. */
  activados: number;
  /** poliza_sctr.trabajadores_planilla. */
  total: number;
  /** activados ÷ total × 100, redondeado a entero; 0 sin planilla. */
  porcentaje: number;
}

/** Estados que cuentan como activados (RN-ACT-13). */
const ACTIVADOS = new Set(['activo', 'bloqueado']);

/**
 * ¿La charla cae dentro de los 12 meses que terminan `hoy` (inclusive)? `fecha` es el instante de la
 * charla (charla.fecha, timestamptz) y cuenta por su día de Lima; `hoy` es un día de Lima a medianoche
 * UTC, como lo da diaDeLima (bug #329: entre las 19:00 y las 24:00 de Lima el día UTC de la charla ya
 * es el siguiente y la charla de hoy quedaba fuera).
 */
export function enUltimos12Meses(fecha: Date, hoy: Date): boolean {
  const inicio = new Date(Date.UTC(hoy.getUTCFullYear() - 1, hoy.getUTCMonth(), hoy.getUTCDate()));
  const dia = diaUtc(diaDeLima(fecha));
  return dia > diaUtc(inicio) && dia <= diaUtc(hoy);
}

/** RN-ACT-13: % de activación de la planilla vigente de una póliza el día `hoy`. */
export function porcentajeActivacion(datos: {
  planilla: readonly TrabajadorEnPlanilla[];
  asistencias: readonly AsistenciaCharla[];
  trabajadoresPlanilla: number;
  hoy: Date;
}): ResultadoActivacion {
  const enCharla = new Set(
    datos.asistencias
      .filter((a) => a.charla_estado === 'cerrada' && enUltimos12Meses(a.fecha, datos.hoy))
      .map((a) => a.usuario_id),
  );
  const contados = new Set<string>();
  for (const t of datos.planilla) {
    if (t.baja_en !== null) continue;
    if (ACTIVADOS.has(t.usuario_estado) || enCharla.has(t.usuario_id)) contados.add(t.usuario_id);
  }
  const total = datos.trabajadoresPlanilla;
  const activados = contados.size;
  return {
    activados,
    total,
    porcentaje: total <= 0 ? 0 : Math.round((activados / total) * 100),
  };
}
