/**
 * Cliente de Calificaciones (HU-A06, #72): resumen, lista por trabajador o detalle y exportaciones
 * (RN-CER-07, RN-CER-08, RN-CER-09; propuestas de P-96, P-97 y P-107).
 */
import { ErrorApi, pedir } from '../usuarios/api';

export { ErrorApi };

export interface EstadoCalificacion {
  codigo: string;
  etiqueta: string;
}

export interface FilaCalificacion {
  matricula_id: string;
  usuario: {
    id: string;
    nombre: string;
    nro_documento: string;
    cargo: string | null;
    sede: { id: string; nombre: string } | null;
  };
  empresa: { id: string; razon_social: string };
  curso: { id: string; titulo: string };
  obligatorio: boolean;
  avance_pct: number;
  nota_final: number | null;
  nota_minima: number;
  intentos: number;
  estado: EstadoCalificacion;
  requiere_accion: boolean;
  texto_puede_rendir: string | null;
  fecha_evaluacion: string | null;
  vence_en: string | null;
  dias_para_vencer: number | null;
  certificado: { id: string; codigo: string; revocado: boolean } | null;
  recertificacion: { estado: EstadoCalificacion; avance_pct: number } | null;
}

export interface TrabajadorCalificaciones {
  usuario: {
    id: string;
    nombre: string;
    nro_documento: string;
    cargo: string | null;
    sede: string | null;
  };
  empresa: { id: string; razon_social: string };
  estado: EstadoCalificacion;
  requiere_accion: boolean;
  promedio: number | null;
  cursos_al_dia: number;
  cursos_total: number;
  cursos: FilaCalificacion[];
}

export interface Lista<T> {
  datos: T[];
  total: number;
  page: number;
  por_pagina: number;
}

export interface GrupoAprobacion {
  id: string;
  nombre: string;
  evaluaciones: number;
  aprobacion_pct: number | null;
  promedio: number | null;
}

export interface Resumen {
  indicadores: {
    promedio: number | null;
    evaluaciones: number;
    aprobados: number;
    aprobacion_pct: number | null;
    desaprobados: number;
    recertificacion: { total: number; vencidos: number; por_vencer: number };
    pendientes: { total: number; en_curso: number; no_iniciado: number };
  };
  distribucion: { rango: string; cantidad: number }[];
  por_curso: GrupoAprobacion[];
  por_sede: GrupoAprobacion[];
  estados: { estado: string; etiqueta: string; cantidad: number }[];
  filas_filtradas: number;
  filas_total: number;
  hay_filtros: boolean;
}

export interface Filtros {
  q: string;
  curso_id: string;
  sede_id: string;
  estado: string;
}

export interface Exportacion {
  id: string;
  tipo: 'calificaciones_xlsx' | 'calificaciones_csv';
  estado: 'pendiente' | 'procesando' | 'lista' | 'fallida';
  filas: number;
  por_correo: boolean;
  mensaje: string | null;
  expira_en: string;
  archivo: string | null;
  url: string | null;
}

/** Filtros de la pantalla. Sin `empresa_id`: el de la consola va aparte (P-99 #197, T-70 #411). */
function parametros(f: Filtros): URLSearchParams {
  const p = new URLSearchParams();
  if (f.q.trim()) p.set('q', f.q.trim());
  if (f.curso_id) p.set('curso_id', f.curso_id);
  if (f.sede_id) p.set('sede_id', f.sede_id);
  if (f.estado && f.estado !== 'todos') p.set('estado', f.estado);
  return p;
}

/** Filtros más la empresa que abre la consola de clientes (null en el portal admin). */
function consulta(f: Filtros, empresaId: string | null): URLSearchParams {
  const p = parametros(f);
  if (empresaId !== null) p.set('empresa_id', empresaId);
  return p;
}

export const obtenerResumen = (f: Filtros, empresaId: string | null = null) =>
  pedir<Resumen>(`/calificaciones/resumen?${consulta(f, empresaId)}`);

export function listarTrabajadores(f: Filtros, page: number, empresaId: string | null = null) {
  const p = consulta(f, empresaId);
  p.set('vista', 'trabajador');
  p.set('page', String(page));
  return pedir<Lista<TrabajadorCalificaciones>>(`/calificaciones?${p}`);
}

export function listarDetalle(f: Filtros, page: number, empresaId: string | null = null) {
  const p = consulta(f, empresaId);
  p.set('vista', 'detalle');
  p.set('page', String(page));
  return pedir<Lista<FilaCalificacion>>(`/calificaciones?${p}`);
}

/**
 * POST /calificaciones/exportaciones (202). La Idempotency-Key evita duplicados al reintentar. La
 * consola manda la empresa del cliente: el admin de aseguradora y el superadmin la deben indicar.
 */
export function exportar(
  tipo: Exportacion['tipo'],
  f: Filtros | null,
  clave: string,
  empresaId: string | null = null,
) {
  const filtros = f === null ? undefined : Object.fromEntries(parametros(f));
  return pedir<Exportacion>('/calificaciones/exportaciones', {
    method: 'POST',
    headers: { 'Idempotency-Key': clave },
    body: JSON.stringify({
      tipo,
      ...(filtros ? { filtros } : {}),
      ...(empresaId === null ? {} : { empresa_id: empresaId }),
    }),
  });
}

export const obtenerExportacion = (id: string) =>
  pedir<Exportacion>(`/exportaciones/${encodeURIComponent(id)}`);
