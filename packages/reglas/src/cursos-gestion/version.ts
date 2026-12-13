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

/** avance_pct con dos decimales (RN-PRO-03): lecciones completadas sobre el total del curso. */
export function avanceRecalculado(totalLecciones: number, completadas: number): number {
  if (totalLecciones <= 0) return 0;
  const pct = (Math.min(completadas, totalLecciones) * 100) / totalLecciones;
  return Math.round(pct * 100) / 100;
}

/** Propuesto en P-80 (#158): aviso del editor antes de guardar en un curso publicado. */
export function avisoVersionNueva(versionActual: number): string {
  return `Este curso está publicado. Guardar crea la versión ${versionActual + 1} y los trabajadores en curso deberán ver de nuevo las lecciones que cambien.`;
}
