import type { EstadoVisible } from '../matricula/matricula.js';

/**
 * Mis rutas, lado trabajador (HU-T11, #85; DF §4.11): avance de la ruta y textos de la pantalla.
 * Lo que la especificación no fija sigue la propuesta conservadora de P-147 (#293).
 */

export const MENSAJES_MIS_RUTAS = {
  // CP-RUT-13 (DF §4.11).
  sinRutas: 'Todavía no tienes rutas asignadas.',
} as const;

/**
 * P-147 (#293), alineado con RN-REP-04: un curso de la ruta cuenta como aprobado mientras su estado
 * visible (RN-CER-07) sea «Aprobado» o «Por vencer». Un «Vencido» no cuenta hasta recertificarlo,
 * aunque para el candado de RN-RUT-04 sí cuente como aprobado (P-109 #208).
 */
export function cuentaComoAprobadoEnRuta(estado: EstadoVisible | null): boolean {
  return estado === 'aprobado' || estado === 'por_vencer';
}

export interface AvanceRuta {
  cursos_aprobados: number;
  cursos_total: number;
  /** Entero de 0 a 100. */
  avance_pct: number;
}

/** DF §4.11 y CP-RUT-12: avance = cursos aprobados ÷ cursos de la ruta, entero. */
export function avanceRuta(estados: readonly (EstadoVisible | null)[]): AvanceRuta {
  const total = estados.length;
  const aprobados = estados.filter(cuentaComoAprobadoEnRuta).length;
  return {
    cursos_aprobados: aprobados,
    cursos_total: total,
    avance_pct: total === 0 ? 0 : Math.round((aprobados / total) * 100),
  };
}

/**
 * P-178 (#433, punto 3; T-82 #437): avance de la ruta en la lista del admin = promedio, en entero,
 * del avance que ve en «Mis rutas» cada trabajador activo que la tiene asignada. Sin ninguno no hay
 * promedio: null, que la pantalla muestra como «—» y no como 0 %.
 */
export function promedioAvanceRuta(avances: readonly number[]): number | null {
  if (avances.length === 0) return null;
  return Math.round(avances.reduce((suma, a) => suma + a, 0) / avances.length);
}
