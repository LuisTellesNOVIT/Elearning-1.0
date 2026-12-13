import { avanceDeLecciones } from '../matricula/matricula.js';
/**
 * RN-CUR-05 (decisión #23, propuesta de P-80 #158): cada cambio de contenido de un curso publicado
 * crea una versión. Las matrículas no_iniciado y en_curso pasan a la versión nueva y conservan el
 * avance de las lecciones cuyo hash_contenido no cambió; las demás no se tocan.
 */

/** Matrículas que pasan a la versión nueva. completado, aprobado y desaprobado no cambian. */
export const ESTADOS_QUE_TOMAN_VERSION_NUEVA = ['no_iniciado', 'en_curso'] as const;

export function tomaVersionNueva(estado: string): boolean {
  return (ESTADOS_QUE_TOMAN_VERSION_NUEVA as readonly string[]).includes(estado);
}

/**
 * RN-PRO-03 · avance_pct = lecciones completadas / lecciones del curso × 100, redondeado a entero.
 * Usa el mismo cálculo que la matrícula (HU-T03).
 */
export function avanceRecalculado(totalLecciones: number, completadas: number): number {
  return avanceDeLecciones(Math.min(completadas, totalLecciones), totalLecciones);
}

/** Propuesto en P-80 (#158): aviso del editor antes de guardar en un curso publicado. */
export function avisoVersionNueva(versionActual: number): string {
  return `Este curso está publicado. Guardar crea la versión ${versionActual + 1} y los trabajadores en curso deberán ver de nuevo las lecciones que cambien.`;
}
