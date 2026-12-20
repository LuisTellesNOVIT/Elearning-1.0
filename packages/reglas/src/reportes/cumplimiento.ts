import type { EstadoVisible } from '../matricula/matricula.js';

/**
 * RN-REP-04 (decisiones #25 y #30): indicadores de cumplimiento. Una sola función para el tablero
 * (GET /tablero, HU-A01), el reporte de avance (HU-A10), la consola de clientes y el retorno a Emifast
 * (RN-INT-13, etapa 3).
 *
 * Trabaja sobre pares trabajador–curso, uno por trabajador y curso (no por matrícula), con el estado
 * de `calificacionTrabajadorCurso` (RN-CER-07, P-96 punto 6): así la matrícula de recertificación no
 * duplica al trabajador (CP-REP-05).
 */

export interface ParTrabajadorCurso {
  usuario_id: string;
  /** usuario.sede_id, para el avance por sede. */
  sede_id: string | null;
  curso_id: string;
  /** Desempate de los cursos críticos (decisión #30). */
  alto_riesgo: boolean;
  /** Título del curso, último desempate de los cursos críticos (orden estable). */
  curso_titulo?: string;
  /**
   * Curso obligatorio para el trabajador: curso.obligatorio y matrícula asignada por la empresa, no
   * por autoinscripción (esObligatorioPara, P-76 #154).
   */
  obligatorio: boolean;
  /** Usuario no dado de baja: ni `inactivo` ni eliminado (propuesta de P-127 #228). */
  usuario_activo: boolean;
  /** Estado de la fila (calificacionTrabajadorCurso); null si solo tiene matrículas cerradas. */
  estado: EstadoVisible | null;
  /** fecha_limite de la matrícula que cursa (DATE a medianoche UTC); null si no tiene. */
  fecha_limite: Date | null;
}

export interface Cumplimiento {
  /** Pares trabajador–curso obligatorio asignados. */
  asignados: number;
  /** Pares que cumplen: certificado vigente o por vencer. */
  cumplen: number;
  /** cumplen ÷ asignados × 100, redondeado a entero; null sin asignados. */
  porcentaje: number | null;
}

/** Cumple mientras tenga un certificado vigente o por vencer del curso (Aprobado o Por vencer). */
export const cumpleCurso = (estado: EstadoVisible | null): boolean =>
  estado === 'aprobado' || estado === 'por_vencer';

/**
 * Universo: cursos obligatorios asignados a usuarios activos, sin contar matrículas cerradas (un par
 * sin estado es el que solo tiene matrículas cerradas).
 */
export const enUniverso = (p: ParTrabajadorCurso): boolean =>
  p.obligatorio && p.usuario_activo && p.estado !== null;

/** Pares repetidos (mismo trabajador y curso) cuentan una sola vez: el primero que llega. */
export function unicos<P extends ParTrabajadorCurso>(pares: readonly P[]): P[] {
  const vistos = new Set<string>();
  return pares.filter((p) => {
    const clave = `${p.usuario_id}|${p.curso_id}`;
    if (vistos.has(clave)) return false;
    vistos.add(clave);
    return true;
  });
}

/** Cumplimiento % = trabajador–curso obligatorio que cumplen ÷ asignados × 100, redondeado a entero. */
export function cumplimiento(pares: readonly ParTrabajadorCurso[]): Cumplimiento {
  const universo = unicos(pares).filter(enUniverso);
  const cumplen = universo.filter((p) => cumpleCurso(p.estado)).length;
  return {
    asignados: universo.length,
    cumplen,
    porcentaje: universo.length === 0 ? null : Math.round((cumplen / universo.length) * 100),
  };
}

const diaUtc = (f: Date): number => Date.UTC(f.getUTCFullYear(), f.getUTCMonth(), f.getUTCDate());

/**
 * Par que impide estar al día: en Vencido o Desaprobado, o con fecha_limite pasada (antes de hoy, día
 * de Lima) sin aprobar.
 */
export const parAtrasado = (p: ParTrabajadorCurso, hoy: Date): boolean =>
  p.estado === 'vencido' ||
  p.estado === 'desaprobado' ||
  (p.fecha_limite !== null && diaUtc(p.fecha_limite) < diaUtc(hoy) && !cumpleCurso(p.estado));

/**
 * Trabajador al día: ningún curso obligatorio en Vencido o Desaprobado y ninguno con fecha_limite
 * pasada (antes de hoy, día de Lima) sin aprobar. Se cuentan los trabajadores activos con al menos un
 * curso obligatorio.
 */
export function trabajadoresAlDia(
  pares: readonly ParTrabajadorCurso[],
  hoy: Date,
): { trabajadores: number; al_dia: number } {
  const porTrabajador = new Map<string, boolean>();
  for (const p of unicos(pares).filter(enUniverso)) {
    porTrabajador.set(
      p.usuario_id,
      (porTrabajador.get(p.usuario_id) ?? true) && !parAtrasado(p, hoy),
    );
  }
  return {
    trabajadores: porTrabajador.size,
    al_dia: [...porTrabajador.values()].filter(Boolean).length,
  };
}

/**
 * Vencidos y por vencer (RN-CER-04): un conteo por trabajador y curso con el certificado más
 * reciente (P-96, punto 6), de los usuarios activos y de todos sus cursos, obligatorios o no. Un
 * certificado revocado se ve «Vencido» (P-97) y cuenta como vencido.
 */
export function conteoVencimientos(pares: readonly ParTrabajadorCurso[]): {
  vencidos: number;
  por_vencer: number;
} {
  const activos = unicos(pares).filter((p) => p.usuario_activo);
  return {
    vencidos: activos.filter((p) => p.estado === 'vencido').length,
    por_vencer: activos.filter((p) => p.estado === 'por_vencer').length,
  };
}

/**
 * Agrega al grupo sin copiar la lista: con decenas de miles de pares, copiarla en cada paso volvía
 * cuadrático el cálculo del consolidado (#74).
 */
function agregar<K>(grupos: Map<K, ParTrabajadorCurso[]>, clave: K, p: ParTrabajadorCurso): void {
  const lista = grupos.get(clave);
  if (lista === undefined) grupos.set(clave, [p]);
  else lista.push(p);
}

/** Avance por sede: el mismo cumplimiento agrupado por usuario.sede_id. */
export function avancePorSede(
  pares: readonly ParTrabajadorCurso[],
): ({ sede_id: string | null } & Cumplimiento)[] {
  const grupos = new Map<string | null, ParTrabajadorCurso[]>();
  for (const p of pares) agregar(grupos, p.sede_id, p);
  return [...grupos.entries()]
    .map(([sede_id, lista]) => ({ sede_id, ...cumplimiento(lista) }))
    .filter((s) => s.asignados > 0);
}

export const CURSOS_CRITICOS = 5;

/**
 * Cursos críticos: los 5 cursos obligatorios con menor cumplimiento (el porcentaje entero que se
 * muestra); ante empate, primero los de alto_riesgo, y luego por título.
 */
export function cursosCriticos(
  pares: readonly ParTrabajadorCurso[],
  limite = CURSOS_CRITICOS,
): ({ curso_id: string; alto_riesgo: boolean; curso_titulo?: string } & Cumplimiento)[] {
  const grupos = new Map<string, ParTrabajadorCurso[]>();
  for (const p of pares) agregar(grupos, p.curso_id, p);
  return [...grupos.entries()]
    .map(([curso_id, lista]) => {
      const primero = lista[0] as ParTrabajadorCurso;
      return {
        curso_id,
        alto_riesgo: primero.alto_riesgo,
        ...(primero.curso_titulo === undefined ? {} : { curso_titulo: primero.curso_titulo }),
        ...cumplimiento(lista),
      };
    })
    .filter((c) => c.asignados > 0)
    .sort(
      (a, b) =>
        (a.porcentaje ?? 0) - (b.porcentaje ?? 0) ||
        Number(b.alto_riesgo) - Number(a.alto_riesgo) ||
        (a.curso_titulo ?? a.curso_id).localeCompare(b.curso_titulo ?? b.curso_id, 'es'),
    )
    .slice(0, limite);
}

export interface IndicadoresCumplimiento {
  cumplimiento: Cumplimiento;
  trabajadores: { trabajadores: number; al_dia: number };
  vencimientos: { vencidos: number; por_vencer: number };
  por_sede: ({ sede_id: string | null } & Cumplimiento)[];
  cursos_criticos: ({
    curso_id: string;
    alto_riesgo: boolean;
    curso_titulo?: string;
  } & Cumplimiento)[];
}

/** RN-REP-04 completo, para el tablero, el reporte de avance y el retorno a Emifast. */
export function indicadoresCumplimiento(
  pares: readonly ParTrabajadorCurso[],
  hoy: Date,
): IndicadoresCumplimiento {
  return {
    cumplimiento: cumplimiento(pares),
    trabajadores: trabajadoresAlDia(pares, hoy),
    vencimientos: conteoVencimientos(pares),
    por_sede: avancePorSede(pares),
    cursos_criticos: cursosCriticos(pares),
  };
}
