/**
 * Datos del Tablero (HU-A01, #71): GET /tablero (07-api-rest.md §13) con los indicadores de
 * RN-REP-04. Usa el mismo `pedir` de la administración: `/v1` en el mismo dominio con el token.
 */
import { ErrorApi, pedir } from '../../../admin/usuarios/api';

export { ErrorApi };

export interface Cumplimiento {
  asignados: number;
  cumplen: number;
  /** Entero de 0 a 100; null sin cursos obligatorios asignados. */
  porcentaje: number | null;
}

export interface SedeTablero extends Cumplimiento {
  sede_id: string | null;
  nombre: string;
  empresa_id: string | null;
  empresa: string | null;
}

export interface CursoCritico extends Cumplimiento {
  curso_id: string;
  titulo: string;
  alto_riesgo: boolean;
}

/** Cumplimiento de una empresa del consolidado (T-69 #410): la tabla del Tablero de la consola. */
export interface EmpresaTablero extends Cumplimiento {
  empresa_id: string;
  razon_social: string;
  trabajadores: { trabajadores: number; al_dia: number };
  vencimientos: { vencidos: number; por_vencer: number };
}

export interface Tablero {
  fecha_corte: string;
  alcance: 'sede' | 'empresa' | 'aseguradora' | 'todo';
  empresa: { id: string; razon_social: string } | null;
  cumplimiento: Cumplimiento;
  trabajadores: { trabajadores: number; al_dia: number };
  vencimientos: { vencidos: number; por_vencer: number };
  por_sede: SedeTablero[];
  cursos_criticos: CursoCritico[];
  /** Solo en el consolidado (AA o SA sin empresa_id); vacío en los demás. */
  por_empresa: EmpresaTablero[];
}

export const obtenerTablero = (empresaId: string | null = null): Promise<Tablero> =>
  pedir<Tablero>(
    empresaId === null ? '/tablero' : `/tablero?empresa_id=${encodeURIComponent(empresaId)}`,
  );

const NUMERO = new Intl.NumberFormat('es-PE');

/** 1240 → «1,240» (es-PE). */
export const numero = (n: number): string => NUMERO.format(n);

/** 70 → «70 %»; sin asignados, «—». */
export const porcentaje = (p: number | null): string => (p === null ? '—' : `${p} %`);

/** «2026-12-04» → «04/12/2026». */
export function fechaCorta(iso: string): string {
  const [anio, mes, dia] = iso.split('-');
  return `${dia}/${mes}/${anio}`;
}
