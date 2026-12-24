import { cumpleCurso, enUniverso, polizaVigente, trabajadoresAlDia, unicos } from '@novit/reglas';
import type { DatosCumplimiento, ParConEmpresa } from '../../reportes/pares-cumplimiento.js';
import { DIA_MS, inicioDelDia, sumarDias } from './calendario.js';

/**
 * Cifras de los avisos programados (RN-NOT-12, T-135 #562). El cumplimiento y los trabajadores al día
 * salen de las funciones de RN-REP-04 sobre los mismos pares del Tablero; aquí solo se decide si hay
 * casos nuevos y se cuentan las pólizas.
 */

export interface CifrasTrabajadores {
  total: number;
  al_dia: number;
  /** Los que no están al día: «Atrasado» o «Vencido» en Reportes. */
  atrasados: number;
}

export function cifrasTrabajadores(pares: readonly ParConEmpresa[], hoy: Date): CifrasTrabajadores {
  const { trabajadores, al_dia } = trabajadoresAlDia(pares, hoy);
  return { total: trabajadores, al_dia, atrasados: trabajadores - al_dia };
}

const entre = (f: Date | null | undefined, desde: Date, antesDe: Date): boolean =>
  f != null && f >= desde && f < antesDe;

/**
 * ¿Algún curso obligatorio pasó su fecha límite sin aprobar, o su certificado venció, desde el día
 * `desde` (inclusive) hasta ayer? Los desaprobados no: el aviso es «cuando pasa la fecha límite».
 */
export const hayAtrasosNuevos = (
  pares: readonly ParConEmpresa[],
  desde: Date,
  hoy: Date,
): boolean =>
  pares.some(
    (p) =>
      enUniverso(p) &&
      !cumpleCurso(p.estado) &&
      (entre(p.fecha_limite, desde, hoy) ||
        (p.estado === 'vencido' && entre(p.vence_en, desde, hoy))),
  );

/** Cursos aprobados en el periodo por los trabajadores de `pares`, como las horas de RN-REP-04. */
export function cursosAprobados(
  pares: readonly ParConEmpresa[],
  aprobaciones: DatosCumplimiento['aprobaciones'],
  periodo: { desde: Date; hasta: Date },
): number {
  const activos = new Set(pares.filter((p) => p.usuario_activo).map((p) => p.usuario_id));
  return aprobaciones.filter(
    (a) =>
      activos.has(a.usuario_id) && a.emitido_en >= periodo.desde && a.emitido_en <= periodo.hasta,
  ).length;
}

/** ¿El hecho ocurrió después del turno anterior y hasta ahora? */
const esNuevo = (cuando: Date, desde: Date, ahora: Date): boolean =>
  cuando > desde && cuando <= ahora;

/**
 * Certificados en «Por vencer» que vencen en `dias` días o menos (el mismo estado que muestra
 * Calificaciones) y si alguno entró en el plazo desde el turno anterior.
 */
export function certificadosPorVencer(
  pares: readonly ParConEmpresa[],
  dias: number,
  hoy: Date,
  desde: Date,
  ahora: Date,
): { cantidad: number; nuevos: boolean } {
  const suyos = unicos(pares).filter(
    (p) =>
      p.usuario_activo &&
      p.estado === 'por_vencer' &&
      entre(p.vence_en, hoy, sumarDias(hoy, dias + 1)),
  );
  return {
    cantidad: suyos.length,
    nuevos: suyos.some((p) =>
      esNuevo(inicioDelDia(sumarDias(p.vence_en as Date, -dias)), desde, ahora),
    ),
  };
}

export interface PolizaAviso {
  id: string;
  empresa_id: string;
  numero: string;
  vigencia_desde: Date;
  vigencia_hasta: Date;
  estado: 'vigente' | 'vencida' | 'anulada';
  creado_en: Date;
}

/**
 * Póliza vigente de una empresa (RN-ACT-02) si vence en `dias` días o menos y no hay otra que la
 * continúe. `entro` es cuándo entró en el plazo: el día que le faltaban `dias`, o cuando se registró si
 * fue después.
 */
export function polizaPorVencer(
  polizas: readonly PolizaAviso[],
  dias: number,
  hoy: Date,
): (PolizaAviso & { entro: Date }) | null {
  const p = polizaVigente(polizas, hoy);
  if (p === null || (p.vigencia_hasta.getTime() - hoy.getTime()) / DIA_MS > dias) return null;
  const renovada = polizas.some(
    (otra) =>
      otra.id !== p.id &&
      otra.estado !== 'anulada' &&
      otra.vigencia_hasta > p.vigencia_hasta &&
      otra.vigencia_desde <= sumarDias(p.vigencia_hasta, 1),
  );
  if (renovada) return null;
  const plazo = inicioDelDia(sumarDias(p.vigencia_hasta, -dias));
  return { ...p, entro: p.creado_en > plazo ? p.creado_en : plazo };
}

/** RN-NOT-12: la empresa estaba por encima del umbral y ahora está en él o por debajo. */
export const cruzaUmbral = (
  anterior: number | undefined,
  actual: number,
  umbral: number,
): boolean => anterior !== undefined && anterior > umbral && actual <= umbral;

/** «1 240»: miles con espacio, como el ejemplo aprobado del catálogo. */
export const conMiles = (n: number): string => String(n).replace(/\B(?=(\d{3})+$)/g, ' ');
