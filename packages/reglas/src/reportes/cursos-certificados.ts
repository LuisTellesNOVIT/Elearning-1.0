import { notaAprobada, porcentaje } from '../certificacion/calificaciones.js';
import { notaPromedioPares, type ParReporte } from './avance.js';
import {
  conteoVencimientos,
  cumpleCurso,
  cumplimiento,
  type Cumplimiento,
  unicos,
} from './cumplimiento.js';

/**
 * Pestañas «Por curso» y «Certificados y vencimientos» de Reportes (T-83 #438; P-178 #433, punto 4;
 * P-183 #454), sobre los mismos pares trabajador–curso del reporte de avance y del Tablero.
 */

/** Par del reporte con la nota mínima de su fila y el vencimiento de su certificado. */
export interface ParReporteCurso extends ParReporte {
  /** matricula.nota_minima de la fila de Calificaciones (P-107, punto 3). */
  nota_minima: number;
  /** vence_en del certificado que manda en la fila (RN-CER-07, P-96); null sin certificado. */
  vence_en: Date | null;
}

export interface CursoDelReporte {
  curso_id: string;
  titulo: string;
  /** curso.obligatorio: los demás llevan la etiqueta «Opcional». */
  obligatorio: boolean;
  alto_riesgo: boolean;
}

export interface FilaCursoReporte extends CursoDelReporte {
  /** Trabajadores no dados de baja con una matrícula no cerrada del curso. */
  inscritos: number;
  /** Cumplimiento de RN-REP-04 del curso; porcentaje null sin asignación obligatoria. */
  avance: Cumplimiento;
  /** Filas con nota de Calificaciones. */
  evaluaciones: number;
  /** Filas con nota ≥ su nota mínima ÷ filas con nota, entero (RN-CER-07); null sin notas. */
  aprobacion_pct: number | null;
  nota_promedio: number | null;
}

/**
 * Avance (RN-REP-04) y aprobación (RN-CER-07) de cada curso activo. Primero los obligatorios, de
 * menor a mayor avance (sin avance, al final); después los demás, por título.
 */
export function reportePorCurso(
  pares: readonly ParReporteCurso[],
  cursos: readonly CursoDelReporte[],
): FilaCursoReporte[] {
  const porCurso = new Map<string, ParReporteCurso[]>();
  for (const p of pares) {
    const lista = porCurso.get(p.curso_id);
    if (lista === undefined) porCurso.set(p.curso_id, [p]);
    else lista.push(p);
  }
  return cursos
    .map((c): FilaCursoReporte => {
      const suyos = porCurso.get(c.curso_id) ?? [];
      // Las filas de Calificaciones: sin eliminados ni las que solo tienen matrículas cerradas.
      const conNota = suyos.filter((p) => p.estado !== null && !p.eliminado && p.nota !== null);
      const aprobadas = conNota.filter((p) =>
        notaAprobada({ nota_final: p.nota, nota_minima: p.nota_minima }),
      ).length;
      return {
        ...c,
        inscritos: unicos(suyos).filter((p) => p.usuario_activo && p.estado !== null).length,
        avance: cumplimiento(suyos),
        evaluaciones: conNota.length,
        aprobacion_pct: porcentaje(aprobadas, conNota.length),
        nota_promedio: notaPromedioPares(suyos),
      };
    })
    .sort(
      (a, b) =>
        Number(b.obligatorio) - Number(a.obligatorio) ||
        (a.obligatorio ? (a.avance.porcentaje ?? 101) - (b.avance.porcentaje ?? 101) : 0) ||
        a.titulo.localeCompare(b.titulo, 'es') ||
        a.curso_id.localeCompare(b.curso_id),
    );
}

export const MESES_VENCIMIENTOS = 12;

export interface CertificadosReporte {
  /** Vigentes y por vencer: el «Certificados vigentes» del reporte de avance (P-100). */
  vigentes: number;
  /** Los mismos del Tablero (RN-CER-04). */
  por_vencer: number;
  vencidos: number;
  /** El mes en curso (Lima) y los 11 siguientes, con los meses sin vencimientos en 0. */
  por_mes: { mes: string; cantidad: number }[];
  /** Vigentes que vencen después del último mes. */
  despues: number;
}

/** `hoy`: día de Lima a medianoche UTC (fechaDeLima), como las columnas DATE. */
export function reporteCertificados(
  pares: readonly ParReporteCurso[],
  hoy: Date,
): CertificadosReporte {
  const inicio = hoy.getUTCFullYear() * 12 + hoy.getUTCMonth();
  const cantidades = Array.from({ length: MESES_VENCIMIENTOS }, () => 0);
  let despues = 0;
  const vigentes = unicos(pares).filter((p) => p.usuario_activo && cumpleCurso(p.estado));
  for (const p of vigentes) {
    if (p.vence_en === null) continue;
    // El que ya venció y el job de las 00:05 aún no pasa a vencido queda en el mes en curso.
    const i = Math.max(0, p.vence_en.getUTCFullYear() * 12 + p.vence_en.getUTCMonth() - inicio);
    if (i < MESES_VENCIMIENTOS) cantidades[i] = (cantidades[i] ?? 0) + 1;
    else despues += 1;
  }
  return {
    vigentes: vigentes.length,
    ...conteoVencimientos(pares),
    por_mes: cantidades.map((cantidad, i) => ({
      mes: `${Math.floor((inicio + i) / 12)}-${String(((inicio + i) % 12) + 1).padStart(2, '0')}`,
      cantidad,
    })),
    despues,
  };
}
